'use client';

import { useEffect } from 'react';

/** Событие: окно перестали тянуть, `--vw` обновлён, раскладка идёт к новой ширине. */
export const VIEWPORT_SETTLED_EVENT = 'viewport:settled';

/** Пауза после последнего `resize`, по которой считаем, что окно перестали тянуть. */
const RESIZE_IDLE_MS = 160;

function motionMs(): number {
  const raw = getComputedStyle(document.body).getPropertyValue('--panel-motion-duration').trim();
  const value = Number.parseFloat(raw);
  if (Number.isNaN(value)) return 520;
  return raw.endsWith('ms') ? value : value * 1000;
}

/**
 * Синхронизация ширины окна в `--vw` и заморозка раскладки на время растягивания.
 *
 * @remarks
 * Пока окно тянут, браузер показывает кадры с запозданием: старый кадр прижат к левому
 * верху и не совпадает с новым, поэтому всё, что едет за краем окна, мерцает. Чтобы
 * старый и новый кадры совпадали, на время растягивания раскладка стоит на ширине, что
 * была до начала (`body[data-viewport-frozen]` фиксирует ширину `body` по `--vw`), и
 * прижата к левому краю. Справа при росте окна виден фон страницы с мягкой кромкой, при
 * сжатии лишнее обрезается. Полоса прокрутки на это время скрыта.
 *
 * Заморозка только для перетаскивания окна мышью (и на рост, и на сжатие). Зум (Ctrl +/-, меняет
 * `devicePixelRatio`), переезд на монитор с другим масштабом и поворот сенсорного экрана
 * пересчитывают раскладку сразу и по центру: там нет запаздывающих кадров, а лист,
 * прижатый влево, дёргался бы.
 *
 * Когда `resize` затих на `RESIZE_IDLE_MS`, `--vw` получает реальную ширину, а ширина
 * `body`, поля центра и положение панелей по переходу доезжают до неё
 * (`body[data-viewport-settling]`). `data-resizing` остаётся общим признаком «без
 * переходов» (его ставят и свайп, и drawer), заморозка идёт отдельным признаком.
 *
 * `--vw` - ширина `body` без полосы прокрутки, чтобы `--side-gutter` и положение
 * панели совпадали с листом пиксель в пиксель. Пока `body` заморожен, его ширину не
 * прочесть, поэтому запоминается разница `clientWidth` окна и `body` (резерв под полосу,
 * `scrollbar-gutter: stable`), и после снятия заморозки ширина берётся от окна.
 */
export function useViewportSync(): void {
  useEffect(() => {
    const body = document.body;
    const root = document.documentElement;
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    let settlingTimer: ReturnType<typeof setTimeout> | undefined;
    let frozen = false;
    /** Сколько окно шире `body` вне заморозки: резерв под полосу прокрутки. */
    let reserve = 0;

    function publish(width: number): void {
      root.style.setProperty('--vw', `${width}px`);
    }

    /** Свободный `body`: читаем его ширину и заодно запоминаем резерв. */
    function publishFree(): void {
      const width = body.clientWidth || root.clientWidth;
      reserve = Math.max(0, root.clientWidth - width);
      publish(width);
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
      frozen = false;
      delete body.dataset['viewportFrozen'];
      delete body.dataset['resizing'];
      body.dataset['viewportSettling'] = 'true';
      /* `width: var(--vw)` на `body` не меняется, пока не обновим `--vw`: переход
         стартует с замороженной ширины. */
      publish(Math.max(0, root.clientWidth - reserve));
      window.dispatchEvent(new Event(VIEWPORT_SETTLED_EVENT));
      if (settlingTimer) clearTimeout(settlingTimer);
      settlingTimer = setTimeout(() => {
        delete body.dataset['viewportSettling'];
        publishFree();
      }, motionMs() + 80);
    }

    let lastDpr = window.devicePixelRatio;
    let lastWidth = root.clientWidth;
    const finePointer = window.matchMedia('(pointer: fine)');
    let reflowTimer: ReturnType<typeof setTimeout> | undefined;

    /** Зум, смена монитора, поворот экрана: раскладка сразу встаёт по новой ширине, без заморозки. */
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

    function onResize(): void {
      const dpr = window.devicePixelRatio;
      const zoomed = dpr !== lastDpr;
      lastDpr = dpr;
      const width = root.clientWidth;
      const widthChanged = width !== lastWidth;
      lastWidth = width;
      /* Изменилась только высота (панель адреса на телефоне): ширина та же, морозить нечего. */
      if (!widthChanged && !zoomed) return;
      /* Зум меняет `devicePixelRatio`, а окно никто не тянет: кадры не запаздывают, и
         лист должен сразу встать по центру. На сенсорных экранах окно не тянут вовсе. */
      if (zoomed || !finePointer.matches) {
        reflowNow();
        return;
      }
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
