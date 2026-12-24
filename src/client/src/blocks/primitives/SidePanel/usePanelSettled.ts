'use client';

import { useEffect, useState } from 'react';

import { panelMotionMs } from './motion';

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
    const t = setTimeout(() => setSettled(true), panelMotionMs());
    return () => clearTimeout(t);
  }, [open]);
  return settled;
}
