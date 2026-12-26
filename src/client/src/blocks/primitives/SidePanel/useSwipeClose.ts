'use client';

import { useEffect, type RefObject } from 'react';

/**
 * Закрытие боковой панели свайпом к её краю на тачскринах.
 *
 * @remarks
 * Для left - свайп влево, для right - свайп вправо. Во время жеста синхронно
 * двигается сама панель и `--side-panel-<side>` на body, чтобы страница, крылья
 * и тени ехали за пальцем 1:1; карусели и вертикальный скролл внутри панели
 * не перехватываются.
 */
export function useSwipeClose({
  open,
  mounted,
  side,
  width,
  close,
  panelRef,
  sheetRef,
  slitHostRef,
}: {
  readonly open: boolean;
  readonly mounted: boolean;
  readonly side: 'left' | 'right';
  readonly width: string;
  readonly close: () => void;
  readonly panelRef: RefObject<HTMLElement | null>;
  readonly sheetRef: RefObject<HTMLDivElement | null>;
  readonly slitHostRef?: RefObject<HTMLDivElement | null> | undefined;
}): void {
  useEffect(() => {
    if (!open || !mounted) return;
    const panel = panelRef.current;
    if (!panel) return;

    const cssKey = side === 'left' ? '--side-panel-left' : '--side-panel-right';
    const dir = side === 'left' ? -1 : 1;

    let tracking = false;
    let lockedHorizontal = false;
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let dragPx = 0;
    let panelW = 0;

    const hasHorizontalScroller = (target: EventTarget | null): boolean => {
      let el = target instanceof Element ? target : null;
      while (el && el !== panel) {
        if (el.getAttribute('data-part') === 'carousel-viewport') return true;
        if (el.scrollWidth > el.clientWidth + 2) {
          const ox = window.getComputedStyle(el).overflowX;
          if (ox === 'auto' || ox === 'scroll') return true;
        }
        el = el.parentElement;
      }
      return false;
    };

    const resetInlineDrag = () => {
      delete document.body.dataset['resizing'];
      panel.style.removeProperty('transform');
      sheetRef.current?.style.removeProperty('transform');
      slitHostRef?.current?.style.removeProperty('transform');
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      if (hasHorizontalScroller(e.target)) return;
      const t = e.touches[0]!;
      tracking = true;
      lockedHorizontal = false;
      startX = t.clientX;
      startY = t.clientY;
      startTime = Date.now();
      dragPx = 0;
      panelW = panel.getBoundingClientRect().width || 320;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!tracking || e.touches.length !== 1) return;
      const t = e.touches[0]!;
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;

      if (!lockedHorizontal) {
        if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
          tracking = false;
          return;
        }
        if (dx * dir > 12 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          lockedHorizontal = true;
          document.body.dataset['resizing'] = 'true';
        } else {
          return;
        }
      }

      if (e.cancelable) e.preventDefault();
      dragPx = Math.max(0, Math.min(panelW, dx * dir));
      // [DOCK-I1] В `squeeze` сам `.side-panel-clip` сжимается вслед за `--side-panel-*`,
      // а слои прижаты к его внутренней стенке — дополнительный `translateX` дал бы двойной сдвиг.
      // В `overlay` clip-хост фиксированной ширины, поэтому все 3 слоя едут через `transform`.
      if (document.body.dataset['panelLayout'] === 'squeeze') {
        panel.style.removeProperty('transform');
        sheetRef.current?.style.removeProperty('transform');
        slitHostRef?.current?.style.removeProperty('transform');
      } else {
        const tx = `translateX(${dir * dragPx}px)`;
        panel.style.transform = tx;
        if (sheetRef.current) sheetRef.current.style.transform = tx;
        if (slitHostRef?.current) slitHostRef.current.style.transform = tx;
      }
      document.body.style.setProperty(cssKey, `max(0px, calc(${width} - ${dragPx}px))`);
    };

    const onTouchEnd = () => {
      if (!tracking) return;
      tracking = false;
      if (!lockedHorizontal) return;
      lockedHorizontal = false;

      const elapsed = Math.max(1, Date.now() - startTime);
      const velocity = dragPx / elapsed;
      const shouldClose =
        dragPx >= Math.max(72, panelW * 0.25) || (dragPx >= 36 && velocity >= 0.45);

      resetInlineDrag();
      /*
        Ширина возвращается и при закрытии: пока вторая панель открыта, признак
        закрывающейся держится до конца хода, и в нём не должна залипнуть
        «недотянутая» ширина от пальца.
      */
      document.body.style.setProperty(cssKey, width);
      if (shouldClose) close();
    };

    panel.addEventListener('touchstart', onTouchStart, { passive: true });
    panel.addEventListener('touchmove', onTouchMove, { passive: false });
    panel.addEventListener('touchend', onTouchEnd, { passive: true });
    panel.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      panel.removeEventListener('touchstart', onTouchStart);
      panel.removeEventListener('touchmove', onTouchMove);
      panel.removeEventListener('touchend', onTouchEnd);
      panel.removeEventListener('touchcancel', onTouchEnd);
      if (lockedHorizontal) {
        resetInlineDrag();
        document.body.style.setProperty(cssKey, width);
      }
    };
  }, [open, mounted, side, width, close, panelRef, sheetRef, slitHostRef]);
}
