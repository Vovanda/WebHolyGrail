'use client';

import { useCallback, useState } from 'react';

/**
 * Состояние открытия панели.
 *
 * @remarks
 * Панель может держать открытость сама (кнопка) или слушаться снаружи
 * (`open`/`onOpenChange` - адрес с решёткой, карточка). Один хук на оба
 * случая: пока снаружи не сказали иначе, состояние живёт внутри, а любое
 * переключение сообщается наружу через `onOpenChange`.
 */
export function usePanelOpen(
  openFromOutside: boolean | undefined,
  onOpenChange: ((open: boolean) => void) | undefined,
): {
  readonly open: boolean;
  readonly setOpen: (next: boolean | ((value: boolean) => boolean)) => void;
  readonly close: () => void;
} {
  const outer = openFromOutside !== undefined;
  const [own, setOwn] = useState(false);
  const open = outer ? (openFromOutside as boolean) : own;
  const setOpen = useCallback(
    (next: boolean | ((value: boolean) => boolean)) => {
      const value = typeof next === 'function' ? next(open) : next;
      if (!outer) setOwn(value);
      onOpenChange?.(value);
    },
    [open, outer, onOpenChange],
  );
  const close = useCallback(() => setOpen(false), [setOpen]);
  return { open, setOpen, close };
}
