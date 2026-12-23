'use client';

import { useEffect, useState } from 'react';

let clientHydrated = false;

/**
 * Монтирование портала панели.
 *
 * @remarks
 * Портал доступен только в браузере: на сервере узла `body` ещё нет. После
 * первой гидратации при мягком переходе между страницами магазина портал
 * может монтироваться сразу, чтобы открытая панель не пропадала на кадр.
 */
export function usePanelMount(): boolean {
  const [mounted, setMounted] = useState(() => clientHydrated);
  useEffect(() => {
    clientHydrated = true;
    setMounted(true);
  }, []);
  return mounted;
}
