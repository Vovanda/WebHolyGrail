'use client';

import { useEffect } from 'react';

import { YIELD_EVENT } from './panel-layout';

/** Панель закрывается, когда соседняя с другой стороны требует места (режим телефона). */
export function usePanelYield({
  open,
  side,
  close,
}: {
  readonly open: boolean;
  readonly side: 'left' | 'right';
  readonly close: () => void;
}): void {
  useEffect(() => {
    if (!open) return;
    const onYield = (event: Event) => {
      if ((event as CustomEvent<string>).detail === side) close();
    };
    window.addEventListener(YIELD_EVENT, onYield);
    return () => window.removeEventListener(YIELD_EVENT, onYield);
  }, [open, side, close]);
}
