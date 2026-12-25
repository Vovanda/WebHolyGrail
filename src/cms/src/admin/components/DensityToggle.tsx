'use client';

import { useEffect, useRef, useState } from 'react';

import {
  ADMIN_DENSITY_EVENT,
  ADMIN_DENSITY_KEY,
  DEFAULT_ADMIN_DENSITY,
  DENSITY_LABELS,
  nextAdminDensity,
  parseAdminDensity,
  type AdminDensity,
} from './admin-density';

/**
 * Переключатель плотности форм админки рядом с темой.
 *
 * @remarks
 * Ставит `data-whg-density` на `<html>` — токены `--base-px`, `--gutter-h` и
 * высоты шапок переключаются в `custom.scss` без правки классов Payload.
 */
export function DensityToggle() {
  const [mode, setMode] = useState<AdminDensity>(DEFAULT_ADMIN_DENSITY);
  const hydratedRef = useRef(false);

  useEffect(() => {
    let initial: AdminDensity = DEFAULT_ADMIN_DENSITY;
    try {
      initial = parseAdminDensity(window.localStorage.getItem(ADMIN_DENSITY_KEY));
    } catch {
      initial = DEFAULT_ADMIN_DENSITY;
    }
    hydratedRef.current = true;
    document.documentElement.dataset['whgDensity'] = initial;
    window.dispatchEvent(new CustomEvent<AdminDensity>(ADMIN_DENSITY_EVENT, { detail: initial }));
    setMode(initial);
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    document.documentElement.dataset['whgDensity'] = mode;
    window.dispatchEvent(new CustomEvent<AdminDensity>(ADMIN_DENSITY_EVENT, { detail: mode }));
  }, [mode]);

  const next = nextAdminDensity(mode);
  const toggle = () => {
    setMode(next);
    try {
      window.localStorage.setItem(ADMIN_DENSITY_KEY, next);
    } catch {
      // Без localStorage выбор работает до перезагрузки.
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={`Плотность: ${DENSITY_LABELS[mode]}. Нажать — ${DENSITY_LABELS[next]}`}
      title={`Плотность: ${DENSITY_LABELS[mode]} → ${DENSITY_LABELS[next]}`}
      data-part="admin-density-toggle"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '2rem',
        height: '2rem',
        padding: 0,
        border: 0,
        borderRadius: '50%',
        background: 'transparent',
        color: 'var(--theme-elevation-800)',
        cursor: 'pointer',
      }}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        {mode === 'dense' ? (
          <>
            <path d="M4 7h16" />
            <path d="M4 10.5h16" />
            <path d="M4 14h16" />
            <path d="M4 17.5h16" />
          </>
        ) : mode === 'comfortable' ? (
          <>
            <path d="M4 6h16" />
            <path d="M4 18h16" />
          </>
        ) : (
          <>
            <path d="M4 6h16" />
            <path d="M4 12h16" />
            <path d="M4 18h16" />
          </>
        )}
      </svg>
    </button>
  );
}
