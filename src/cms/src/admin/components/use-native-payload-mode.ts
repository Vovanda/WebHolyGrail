'use client';

import { useEffect, useState } from 'react';

import {
  ADMIN_DENSITY_EVENT,
  ADMIN_DENSITY_KEY,
  parseAdminDensity,
  type AdminDensity,
} from './admin-density';

/**
 * Возвращает `true`, когда пользователь переключил админку в режим
 * «Штатный Payload» (`data-whg-density="comfortable"`).
 */
export function useNativePayloadMode(): boolean {
  const [nativePayload, setNativePayload] = useState(false);

  useEffect(() => {
    const sync = (raw: string | undefined) => {
      setNativePayload(raw === 'comfortable');
    };
    let initial = document.documentElement.dataset['whgDensity'];
    if (!initial) {
      try {
        initial = parseAdminDensity(window.localStorage.getItem(ADMIN_DENSITY_KEY));
      } catch {
        initial = undefined;
      }
    }
    sync(initial);
    const handleChange = (event: Event) => {
      const detail = (event as CustomEvent<AdminDensity>).detail;
      sync(detail ?? document.documentElement.dataset['whgDensity']);
    };
    window.addEventListener(ADMIN_DENSITY_EVENT, handleChange);
    return () => window.removeEventListener(ADMIN_DENSITY_EVENT, handleChange);
  }, []);

  return nativePayload;
}
