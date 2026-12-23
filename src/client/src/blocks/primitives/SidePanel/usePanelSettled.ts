'use client';

import { useEffect, useState } from 'react';

/**
 * Оседание панели после выезда.
 *
 * @remarks
 * Скроллбар панели показывается только после завершения выезда и мгновенно
 * прячется при начале закрытия, чтобы серая полоса не портила кромку в
 * движении. Длительность берётся из CSS-переменной `--panel-motion-duration`,
 * при активном `data-resizing` (тянут край окна) оседание мгновенное.
 */
export function usePanelSettled(open: boolean): boolean {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!open) {
      setSettled(false);
      return;
    }
    if (typeof document !== 'undefined' && document.body.dataset['resizing'] === 'true') {
      setSettled(true);
      return;
    }
    const raw =
      typeof window !== 'undefined'
        ? getComputedStyle(document.documentElement)
            .getPropertyValue('--panel-motion-duration')
            .trim()
        : '';
    const parsed = raw.endsWith('ms')
      ? parseFloat(raw)
      : raw.endsWith('s')
        ? parseFloat(raw) * 1000
        : 520;
    const ms = Number.isFinite(parsed) && parsed > 0 ? parsed : 520;
    const t = setTimeout(() => setSettled(true), ms);
    return () => clearTimeout(t);
  }, [open]);
  return settled;
}
