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
/** Селектор верхнего модала, при открытии которого Escape не закрывает боковую панель. */
export const MODAL_OVERLAY_SELECTOR =
  '.yarl__portal, .yarl__root, [role="dialog"][aria-modal="true"]';

/** Создаёт обработчик `keydown` для закрытия панели по Escape. */
export function createEscapeKeyHandler({
  close,
  hasOpenModal,
}: {
  readonly close: () => void;
  readonly hasOpenModal: () => boolean;
}): (event: Pick<KeyboardEvent, 'key'>) => void {
  return (event) => {
    if (event.key !== 'Escape') return;
    if (hasOpenModal()) return;
    close();
  };
}

export function useEscapeClose({
  open,
  close,
}: {
  readonly open: boolean;
  readonly close: () => void;
}): void {
  useEffect(() => {
    if (!open) return;
    const onKey = createEscapeKeyHandler({
      close,
      hasOpenModal: () => Boolean(document.querySelector(MODAL_OVERLAY_SELECTOR)),
    });
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);
}
