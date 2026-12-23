'use client';

import { useEffect, useRef } from 'react';

/**
 * Публикация открытости панели на `body`.
 *
 * @remarks
 * Центр отодвигается правилом в стилях по признаку на `body` (`data-side-panel-*`)
 * и по ширине `--side-panel-<side>`. Стороны считаются порознь: при открытой
 * левой и открывшейся правой страница доезжает на разницу одним движением.
 *
 * При закрытии признак снимается сразу, чтобы страница вернулась плавно вместе
 * с панелью. При размонтировании на переходе в другой раздел новой странице
 * даётся один кадр подхватить открытую панель.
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
    return () => {
      if (!openRef.current) {
        delete body.dataset[dataKey];
        body.style.removeProperty(cssKey);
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
