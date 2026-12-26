'use client';

import { useEffect } from 'react';
import { MEDIA_RENDITIONS } from 'contracts';

import { trackClientEvent } from '@/lib/observability/client-telemetry';
import { readNetworkHints, widthCapFor } from '@/lib/media-network';

/** Кадры, которые наводит помощник: их помечает кубик картинки. */
const SELECTOR = 'img[data-part="media-image"]';

/** Сколько ждать, прежде чем сказать про медленную сеть. */
const SLOW_HINT_MS = 5000;

/**
 * Ступень, с которой начинается показ.
 *
 * @remarks
 * Самая мелкая из нарезанных. Весит десятки килобайт и приходит раньше, чем
 * человек успевает посмотреть на место кадра.
 */
const FIRST_STEP = MEDIA_RENDITIONS[0].width;

/**
 * Наведение кадров на резкость.
 *
 * @remarks
 * Делает только то, что известно браузеру и не известно серверу: какое
 * у зрителя соединение и пришёл ли кадр.
 *
 * Показ идёт ступенями. Сперва помощник просит мелкую ступень - она приходит
 * за доли секунды, и на месте кадра сразу стоит картинка, а не размытое пятно.
 * Как только она пришла, он возвращает настоящую подсказку о месте, и браузер
 * догружает нужную ступень поверх. Кадр при этом не двигается и не меняет
 * размеров: меняется только резкость, поэтому подмены как рывка не видно.
 *
 * Разметка так не умеет: сервер о сети зрителя не знает, а заявить мелкий
 * размер всем - значит оставить с мылом тех, у кого сеть хорошая.
 *
 * Ещё помощник помечает кадр, который не пришёл за несколько секунд: у него
 * проступает надпись. Размытое пятно без объяснения читается как поломка.
 *
 * Стоит один раз в раскладке сайта. Сам ничего не рисует.
 */
/** Размеченные части DOM-рамки для тестирования без браузера. */
export interface MediaFrameTarget {
  readonly complete: boolean;
  readonly naturalWidth: number;
  readonly currentSrc: string;
  sizes: string;
  readonly dataset: Record<string, string | undefined>;
}

/**
 * Применяет итог загрузки (load / error / initial scan) к `img` и его рамке.
 *
 * @remarks
 * При `error` (например, недоступен CDN) `data-ready` НЕ ставится — слой
 * блур-заготовки остаётся видимым под текстом «Кадр не догрузился».
 */
export function applyMediaOutcome(
  img: MediaFrameTarget,
  frameDataset: Record<string, string | undefined> | null,
  outcome: 'load' | 'error' | 'init',
  firstStep: number,
  cap: number | null,
): void {
  if (outcome === 'error') {
    img.dataset['failed'] = '';
    if (frameDataset) {
      delete frameDataset['slow'];
      frameDataset['failed'] = '';
    }
    return;
  }

  if (outcome === 'init') {
    if (img.complete && img.naturalWidth > 0) {
      delete img.dataset['failed'];
      if (frameDataset) frameDataset['ready'] = 'now';
      return;
    }
    if (img.complete && img.naturalWidth === 0 && img.currentSrc) {
      img.dataset['failed'] = '';
      if (frameDataset) {
        delete frameDataset['slow'];
        frameDataset['failed'] = '';
      }
      return;
    }
    if (img.sizes) img.sizes = `${firstStep}px`;
    return;
  }

  // outcome === 'load': первая ступень пришла — поднимаем sizes и гасим блур.
  delete img.dataset['failed'];
  const place = img.dataset['place'];
  if (place && !(cap !== null && cap < FIRST_STEP)) {
    delete img.dataset['place'];
    img.sizes = place;
  }
  if (frameDataset) {
    delete frameDataset['slow'];
    if (!frameDataset['ready']) frameDataset['ready'] = 'fade';
  }
}

export function MediaReveal() {
  useEffect(() => {
    const cap = widthCapFor(readNetworkHints());
    const first = cap === null ? FIRST_STEP : Math.min(cap, FIRST_STEP);
    const frameDatasetOf = (node: Element | null): Record<string, string | undefined> | null => {
      const frame = node?.closest('[data-part="media-image-frame"]');
      return frame instanceof HTMLElement ? frame.dataset : null;
    };

    document.querySelectorAll<HTMLImageElement>(SELECTOR).forEach((img) => {
      applyMediaOutcome(img, frameDatasetOf(img), 'init', first, cap);
    });

    const onLoad = (event: Event) => {
      /*
        Слушаем весь документ, а событие «ошибка» кидает не только картинка:
        плеер шлёт своё, и цель у него - не узел разметки вовсе. Поэтому
        сначала проверяем, что перед нами элемент, и только потом спрашиваем
        его о совпадении.
      */
      const target = event.target;
      if (!(target instanceof HTMLImageElement) || !target.matches(SELECTOR)) return;
      const isErr = event.type === 'error';
      applyMediaOutcome(target, frameDatasetOf(target), isErr ? 'error' : 'load', first, cap);
      if (isErr) {
        trackClientEvent('warn', 'media', 'media_error', 'Image failed to load', {
          component: 'MediaReveal',
          meta: { src: (target.currentSrc || target.getAttribute('src') || '').slice(0, 180) },
        });
      }
    };

    document.addEventListener('load', onLoad, true);
    document.addEventListener('error', onLoad, true);

    const hint = window.setTimeout(() => {
      let slowCount = 0;
      document.querySelectorAll<HTMLImageElement>(SELECTOR).forEach((img) => {
        if (img.complete && img.naturalWidth > 0) return;
        const ds = frameDatasetOf(img);
        if (ds && !('failed' in ds)) {
          ds['slow'] = '';
          slowCount += 1;
        }
      });
      if (slowCount > 0) {
        trackClientEvent(
          'warn',
          'media',
          'media_slow',
          `Slow images detected (> ${SLOW_HINT_MS}ms)`,
          {
            component: 'MediaReveal',
            durationMs: SLOW_HINT_MS,
            meta: { count: slowCount },
          },
        );
      }
    }, SLOW_HINT_MS);

    return () => {
      window.clearTimeout(hint);
      document.removeEventListener('load', onLoad, true);
      document.removeEventListener('error', onLoad, true);
    };
  }, []);

  return null;
}
