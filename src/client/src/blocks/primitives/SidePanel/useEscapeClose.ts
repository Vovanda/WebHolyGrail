'use client';

import { useEffect } from 'react';

/**
 * Закрытие панели по Escape.
 *
 * @remarks
 * Escape должен закрывать только верхний модал (PhotoLightbox / диалог), а не
 * панель под ним, поэтому при открытом `[role="dialog"][aria-modal="true"]`
 * или лайтбоксе нажатие игнорируется.
 */
export function useEscapeClose({
  open,
  close,
}: {
  readonly open: boolean;
  readonly close: () => void;
}): void {
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (
        document.querySelector('.yarl__portal, .yarl__root, [role="dialog"][aria-modal="true"]')
      ) {
        return;
      }
      close();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);
}
