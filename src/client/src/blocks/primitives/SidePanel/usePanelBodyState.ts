'use client';

import { useEffect, useRef } from 'react';

import { syncPanelLayout } from './panel-layout';

/**
 * Публикация открытости панели на `body`.
 *
 * @remarks
 * Центр уступает место правилом в стилях по признаку на `body` (`data-side-panel-*`)
 * и по ширине `--side-panel-<side>`. Стороны считаются порознь. Режим раскладки
 * (`data-panel-layout`) выбирается при открытии и при закрытии соседней панели; когда
 * окно перестали тянуть, его пересчитывает общий `ViewportSync`.
 *
 * При закрытии признак снимается сразу: центр и крылья возвращаются по переходу, вместе
 * с панелью, и левая и правая идут по одним правилам. При размонтировании на переходе
 * в другой раздел новой странице даётся один кадр подхватить открытую панель.
 */
export interface PanelBodyTarget {
  readonly dataset: Record<string, string | undefined>;
  readonly style: {
    setProperty: (name: string, value: string) => void;
    removeProperty: (name: string) => void;
  };
}

/**
 * Управляет публикацией открытости панели на `body` и её очисткой при закрытии
 * или размонтировании (с отсрочкой в один кадр при переходе между страницами).
 */
export function attachPanelBodyState({
  body,
  side,
  width,
  ownerId,
  isStillOpen,
  hasOpenPanel,
  syncLayout,
  scheduleFrame,
}: {
  readonly body: PanelBodyTarget;
  readonly side: 'left' | 'right';
  readonly width: string;
  /** Идентификатор владельца стороны: при смене панели на той же стороне cleanup прежней не сносит состояние новой. */
  readonly ownerId?: string | undefined;
  readonly isStillOpen: () => boolean;
  readonly hasOpenPanel: (side: 'left' | 'right') => boolean;
  readonly syncLayout: () => void;
  readonly scheduleFrame: (cb: () => void) => void;
}): () => void {
  const dataKey = side === 'left' ? 'sidePanelLeft' : 'sidePanelRight';
  const ownerKey = side === 'left' ? 'sidePanelLeftOwner' : 'sidePanelRightOwner';
  const cssKey = side === 'left' ? '--side-panel-left' : '--side-panel-right';
  body.dataset[dataKey] = 'open';
  if (ownerId) body.dataset[ownerKey] = ownerId;
  body.style.setProperty(cssKey, width);
  body.dataset['panelLast'] = side;
  syncLayout();

  const stillOwned = () =>
    !ownerId || !body.dataset[ownerKey] || body.dataset[ownerKey] === ownerId;

  return () => {
    if (!stillOwned()) return;
    if (!isStillOpen()) {
      delete body.dataset[dataKey];
      delete body.dataset[ownerKey];
      body.style.removeProperty(cssKey);
      /* Осталась одна панель: ей могло хватить места рядом - режим пересчитывается. */
      scheduleFrame(syncLayout);
      return;
    }
    scheduleFrame(() => {
      if (!stillOwned()) return;
      if (!hasOpenPanel(side)) {
        delete body.dataset[dataKey];
        delete body.dataset[ownerKey];
        body.style.removeProperty(cssKey);
        syncLayout();
      }
    });
  };
}

export function usePanelBodyState({
  open,
  side,
  width,
  ownerId,
}: {
  readonly open: boolean;
  readonly side: 'left' | 'right';
  readonly width: string;
  readonly ownerId?: string | undefined;
}): void {
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    if (!open) return;
    return attachPanelBodyState({
      body: document.body,
      side,
      width,
      ownerId,
      isStillOpen: () => openRef.current,
      hasOpenPanel: (s) =>
        Boolean(document.querySelector(`aside[data-side="${s}"][data-open="true"]`)),
      syncLayout: syncPanelLayout,
      scheduleFrame: (cb) => {
        requestAnimationFrame(cb);
      },
    });
  }, [open, side, width, ownerId]);
}
