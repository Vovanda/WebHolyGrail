'use client';

import { useEffect, useRef } from 'react';

import { panelMotionMs } from './motion';

/** Событие: окно перестали тянуть, `--vw` обновлён, раскладка идёт к новой ширине. */
export const VIEWPORT_SETTLED_EVENT = 'viewport:settled';

/** Пауза после последнего `resize`, по которой считаем, что окно перестали тянуть. */
export const RESIZE_IDLE_MS = 160;

export type ResizeAction = 'ignore' | 'reflow' | 'freeze';

/**
 * Что делать с очередным `resize`.
 *
 * @remarks
 * Изменилась только высота (адресная строка телефона, панель DevTools снизу) -
 * ничего. Зум меняет `devicePixelRatio`, а окно никто не тянет: кадры не
 * запаздывают, лист сразу встаёт по новой ширине. На сенсорных экранах окно не
 * тянут вовсе. Остальное - перетаскивание окна мышью, раскладка замирает.
 */
export function classifyResize(input: {
  readonly zoomed: boolean;
  readonly widthChanged: boolean;
  readonly finePointer: boolean;
}): ResizeAction {
  if (!input.widthChanged && !input.zoomed) return 'ignore';
  if (input.zoomed || !input.finePointer) return 'reflow';
  return 'freeze';
}

/**
 * Ширина листа для `settle()`: вычитает известную ширину полосы прокрутки
 * (`scrollbar-gutter: stable`), чтобы в конце доезда `--vw` не прыгнул на 15px.
 */
export function settledViewportWidth(rootWidth: number, gutter: number): number {
  return Math.max(0, rootWidth - Math.max(0, gutter));
}

/**
 * Синхронизация ширины листа в `--vw` и заморозка раскладки на время растягивания.
 *
 * @remarks
 * Пока окно тянут, браузер показывает кадры с запозданием: старый кадр прижат к левому
 * верху и не совпадает с новым, поэтому всё, что едет за краем окна, мерцает. Чтобы
 * старый и новый кадры совпадали, на время растягивания раскладка стоит на ширине, что
 * была до начала (`body[data-viewport-frozen]` фиксирует ширину `body` по `--vw`), и
 * прижата к левому краю. Справа при росте окна виден фон страницы с мягкой кромкой, при
 * сжатии лишнее обрезается. Полоса прокрутки на это время скрыта.
 *
 * Когда `resize` затих на `RESIZE_IDLE_MS`, `--vw` получает реальную ширину, а ширина
 * `body`, поля центра и положение панелей по переходу доезжают до неё
 * (`body[data-viewport-settling]`). Зум и сенсорные экраны идут мимо заморозки
 * (`classifyResize`). `data-resizing` остаётся общим признаком «без переходов» (его
 * ставят и свайп, и drawer), заморозка идёт отдельным признаком.
 *
 * `--vw` - ширина листа без полосы прокрутки (`html { scrollbar-gutter: stable }`
 * держит её вне `clientWidth`). Смена ширины окна определяется по `innerWidth`: он не
 * меняется, когда заморозка прячет полосу прокрутки и доезд возвращает её.
 *
 * Хук глобальный: монтируется один раз на лист (`ViewportSync` в `SiteLayout`), потому
 * что от `--vw` зависят центр, шапка и бургер на любой странице, а не только там, где
 * есть панели.
 */
/**
 * [DOCK-T5 / DOCK-I1] Синхронизация ширины листа в `--vw` и заморозка раскладки на время растягивания.
 */
export function useViewportSync(options?: {
  /** Возвращает `true`, если после ресайза сменится режим `DOCK-S1 <-> DOCK-S2` и нужен атомарный `reflowNow`. */
  readonly shouldSnapSettle?: (nextViewport: number) => boolean;
}): void {
  const shouldSnapRef = useRef(options?.shouldSnapSettle);
  shouldSnapRef.current = options?.shouldSnapSettle;

  useEffect(() => {
    const body = document.body;
    const root = document.documentElement;
    const finePointer = window.matchMedia('(pointer: fine)');
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    let settlingTimer: ReturnType<typeof setTimeout> | undefined;
    let reflowTimer: ReturnType<typeof setTimeout> | undefined;
    let frozen = false;
    let lastDpr = window.devicePixelRatio;
    let lastWidth = window.innerWidth;
    let lastGutter = 0;

    function publish(width: number): void {
      root.style.setProperty('--vw', `${width}px`);
    }

    /** Свободный `body`: его ширина и есть ширина листа (без полосы прокрутки). */
    function publishFree(): void {
      const sheet = body.clientWidth || root.clientWidth;
      if (root.clientWidth > 0 && window.innerWidth >= root.clientWidth) {
        lastGutter = window.innerWidth - root.clientWidth;
      }
      publish(sheet);
    }
    publishFree();

    // ResizeObserver на <body> ловит появление/исчезновение скроллбара вне ресайза окна.
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (!frozen && !body.dataset['viewportSettling']) publishFree();
          })
        : null;
    ro?.observe(body);

    function settle(): void {
      const nextVw = settledViewportWidth(root.clientWidth, lastGutter);
      /* [DOCK-T5] Смена `squeeze <-> overlay` переключает механизм центра (`margin` <-> `transform`):
         плавный доезд здесь даёт провал/наезд, поэтому переиспользуем атомарный `reflowNow()`. */
      if (shouldSnapRef.current?.(nextVw)) {
        reflowNow();
        return;
      }
      frozen = false;
      delete body.dataset['viewportFrozen'];
      delete body.dataset['resizing'];
      body.dataset['viewportSettling'] = 'true';
      /* Ширина `body` ещё держится по старому `--vw`, поэтому читаем окно и вычитаем
         последнюю известную ширину полосы прокрутки (`scrollbar-gutter: stable`). */
      publish(nextVw);
      window.dispatchEvent(new Event(VIEWPORT_SETTLED_EVENT));
      if (settlingTimer) clearTimeout(settlingTimer);
      settlingTimer = setTimeout(() => {
        delete body.dataset['viewportSettling'];
        publishFree();
      }, panelMotionMs() + 80);
    }

    /** Зум, смена монитора, поворот экрана: раскладка сразу встаёт по новой ширине. */
    function reflowNow(): void {
      if (frozen) {
        frozen = false;
        delete body.dataset['viewportFrozen'];
        if (idleTimer) clearTimeout(idleTimer);
      }
      if (settlingTimer) clearTimeout(settlingTimer);
      delete body.dataset['viewportSettling'];
      body.dataset['resizing'] = 'true';
      publishFree();
      window.dispatchEvent(new Event(VIEWPORT_SETTLED_EVENT));
      if (reflowTimer) clearTimeout(reflowTimer);
      reflowTimer = setTimeout(() => {
        if (!frozen) delete body.dataset['resizing'];
      }, RESIZE_IDLE_MS);
    }

    function freeze(): void {
      if (!frozen) {
        frozen = true;
        if (settlingTimer) clearTimeout(settlingTimer);
        delete body.dataset['viewportSettling'];
        body.dataset['viewportFrozen'] = 'true';
      }
      body.dataset['resizing'] = 'true';
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(settle, RESIZE_IDLE_MS);
    }

    function onResize(): void {
      const dpr = window.devicePixelRatio;
      const width = window.innerWidth;
      const action = classifyResize({
        zoomed: dpr !== lastDpr,
        widthChanged: width !== lastWidth,
        finePointer: finePointer.matches,
      });
      lastDpr = dpr;
      lastWidth = width;
      if (action === 'reflow') reflowNow();
      else if (action === 'freeze') freeze();
    }

    window.addEventListener('resize', onResize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', onResize);
      if (idleTimer) clearTimeout(idleTimer);
      if (settlingTimer) clearTimeout(settlingTimer);
      if (reflowTimer) clearTimeout(reflowTimer);
      delete body.dataset['viewportFrozen'];
      delete body.dataset['viewportSettling'];
      delete body.dataset['resizing'];
    };
  }, []);
}
