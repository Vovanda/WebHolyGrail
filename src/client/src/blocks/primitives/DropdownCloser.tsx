'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Закрывает открытые `Dropdown` по щелчку мимо, по Esc и после перехода.
 *
 * @remarks
 * Один на страницу. `<details>` сам по себе закрывается только своей кнопкой:
 * без помощника выбранное значение уводило на новый адрес, а панель так и
 * оставалась открытой поверх выдачи.
 */
export function DropdownCloser() {
  const pathname = usePathname();
  const search = useSearchParams();

  useEffect(() => {
    const closeAll = (except?: Element | null) => {
      for (const d of document.querySelectorAll<HTMLDetailsElement>(
        'details[data-dropdown][open]',
      )) {
        if (!except || !d.contains(except)) d.open = false;
      }
    };
    const clampPanel = (details: HTMLDetailsElement) => {
      const panel = details.querySelector<HTMLElement>('[data-part="dropdown-panel"]');
      if (!panel) return;
      panel.style.transform = '';
      if (!details.open) return;
      const pad = 16;
      const rect = panel.getBoundingClientRect();
      let dx = 0;
      if (rect.right > window.innerWidth - pad) {
        dx = window.innerWidth - pad - rect.right;
      } else if (rect.left < pad) {
        dx = pad - rect.left;
      }
      if (dx !== 0) panel.style.transform = `translateX(${dx}px)`;
    };

    const onToggle = (event: Event) => {
      const target = event.target;
      if (target instanceof HTMLDetailsElement && target.hasAttribute('data-dropdown')) {
        clampPanel(target);
      }
    };

    const onClick = (event: MouseEvent) => closeAll(event.target as Element);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeAll();
    };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    document.addEventListener('toggle', onToggle, true);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('toggle', onToggle, true);
    };
  }, []);

  // Выбор внутри панели - переход по адресу: после него панели закрыты.
  useEffect(() => {
    for (const d of document.querySelectorAll<HTMLDetailsElement>('details[data-dropdown][open]')) {
      d.open = false;
    }
  }, [pathname, search]);

  return null;
}
