'use client';

import { useEffect } from 'react';

import { CLAIM_EVENT, YIELD_EVENT, type PanelClaimDetail } from './panel-layout';

/**
 * Решает, должна ли открытая панель закрыться по событию `side-panel:claim`
 * (новая панель заняла ту же сторону) или `side-panel:yield` (соседняя сторона
 * потребовала места в узком окне).
 */
export function shouldCloseOnClaim(
  detail: PanelClaimDetail | null | undefined,
  own: { readonly side: 'left' | 'right'; readonly id: string },
): boolean {
  return Boolean(detail && detail.side === own.side && detail.id !== own.id);
}

/**
 * Панель закрывается в двух случаях:
 * 1) соседняя с другой стороны требует места (`YIELD_EVENT`);
 * 2) другая панель открылась на той же стороне (`CLAIM_EVENT`) - на одной
 *    стороне одновременно открыта максимум одна push-панель.
 */
export function usePanelYield({
  open,
  side,
  id,
  close,
  onSuperseded,
}: {
  readonly open: boolean;
  readonly side: 'left' | 'right';
  readonly id: string;
  readonly close: () => void;
  /** Вызывается при закрытии из-за открытия другой панели на той же стороне (мгновенная подмена без наложения). */
  readonly onSuperseded?: (() => void) | undefined;
}): void {
  useEffect(() => {
    if (!open) return;

    // Заявляем о захвате стороны, чтобы прежняя открытая панель на ней закрылась.
    window.dispatchEvent(new CustomEvent<PanelClaimDetail>(CLAIM_EVENT, { detail: { side, id } }));

    const onYield = (event: Event) => {
      if ((event as CustomEvent<string>).detail === side) close();
    };
    const onClaim = (event: Event) => {
      if (shouldCloseOnClaim((event as CustomEvent<PanelClaimDetail>).detail, { side, id })) {
        onSuperseded?.();
        close();
      }
    };

    window.addEventListener(YIELD_EVENT, onYield);
    window.addEventListener(CLAIM_EVENT, onClaim);
    return () => {
      window.removeEventListener(YIELD_EVENT, onYield);
      window.removeEventListener(CLAIM_EVENT, onClaim);
    };
  }, [open, side, id, close, onSuperseded]);
}
