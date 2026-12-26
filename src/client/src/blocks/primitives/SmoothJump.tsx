'use client';

import { useEffect } from 'react';

import { installSmoothJump } from '@/lib/smooth-jump';

/**
 * Клиентский адаптер плавного прыжка по якорям («The Smooth Jump»).
 *
 * @remarks
 * Включён по умолчанию и отключается системным флагом `ui.smoothJump` в админке.
 * Вешает атрибут `data-smooth-jump="true"` на `<html>`, чтобы соседние компоненты
 * (`SideTreePanel`) не дублировали подсветку заголовка до завершения прыжка.
 */
export function SmoothJump({ enabled }: { readonly enabled: boolean }) {
  useEffect(() => {
    if (!enabled) return;
    document.documentElement.setAttribute('data-smooth-jump', 'true');
    const dispose = installSmoothJump();
    return () => {
      dispose();
      document.documentElement.removeAttribute('data-smooth-jump');
    };
  }, [enabled]);

  return null;
}
