'use client';

import { useEffect, useRef } from 'react';

import { syncPanelLayout } from './panel-layout';
import { VIEWPORT_SETTLED_EVENT } from './useViewportSync';

/**
 * Публикация открытости панели на `body`.
 *
 * @remarks
 * Центр уступает место правилом в стилях по признаку на `body` (`data-side-panel-*`)
 * и по ширине `--side-panel-<side>`. Стороны считаются порознь. Режим раскладки
 * (`data-panel-layout`) выбирается при открытии и когда окно перестали тянуть, пока панель открыта.
 *
 * При закрытии признак снимается сразу: центр и крылья возвращаются по переходу, вместе
 * с панелью, и левая и правая идут по одним правилам. При размонтировании на переходе
 * в другой раздел новой странице даётся один кадр подхватить открытую панель.
 */
export function usePanelBodyState({
  open,
  side,
  width,
}: {
  readonly open: boolean;
  readonly side: 'left' | 'right';
  readonly width: string;
}): void {
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    if (!open) return;
    const body = document.body;
    const dataKey = side === 'left' ? 'sidePanelLeft' : 'sidePanelRight';
    const cssKey = side === 'left' ? '--side-panel-left' : '--side-panel-right';
    body.dataset[dataKey] = 'open';
    body.style.setProperty(cssKey, width);
    body.dataset['panelLast'] = side;
    syncPanelLayout();
    window.addEventListener(VIEWPORT_SETTLED_EVENT, syncPanelLayout);
    return () => {
      window.removeEventListener(VIEWPORT_SETTLED_EVENT, syncPanelLayout);
      if (!openRef.current) {
        delete body.dataset[dataKey];
        body.style.removeProperty(cssKey);
        /* Осталась одна панель: ей могло хватить места рядом - режим пересчитывается. */
        requestAnimationFrame(syncPanelLayout);
        return;
      }
      requestAnimationFrame(() => {
        if (!document.querySelector(`aside[data-side="${side}"][data-open="true"]`)) {
          delete body.dataset[dataKey];
          body.style.removeProperty(cssKey);
        }
      });
    };
  }, [open, side, width]);
}
