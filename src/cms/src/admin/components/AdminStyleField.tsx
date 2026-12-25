'use client';

import { useEffect, useState } from 'react';

import {
  ADMIN_DENSITY_EVENT,
  ADMIN_STYLE_OPTIONS,
  DEFAULT_ADMIN_DENSITY,
  applyAdminDensity,
  readStoredAdminDensity,
  type AdminDensity,
} from './admin-density';

/**
 * Выбор стиля админки в «Настройки сайта -> Оформление».
 *
 * @remarks
 * Настройка личная для браузера (хранится в `localStorage` и сразу ставит
 * `data-whg-density` на `<html>` без сохранения документа). По умолчанию
 * активен компактный стиль WHG (рекомендуется).
 */
export function AdminStyleField() {
  const [mode, setMode] = useState<AdminDensity>(DEFAULT_ADMIN_DENSITY);

  useEffect(() => {
    const initial = readStoredAdminDensity();
    setMode(initial);
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<AdminDensity>).detail;
      if (detail) setMode(detail);
    };
    window.addEventListener(ADMIN_DENSITY_EVENT, onChange);
    return () => window.removeEventListener(ADMIN_DENSITY_EVENT, onChange);
  }, []);

  const select = (next: AdminDensity) => {
    setMode(next);
    applyAdminDensity(next, { persist: true });
  };

  return (
    <section
      className="whg-admin-style"
      data-whg-custom-field="admin-style"
      aria-labelledby="whg-admin-style-heading"
    >
      <div className="whg-admin-style__head">
        <h3 id="whg-admin-style-heading" className="whg-admin-style__title">
          Стиль админки
        </h3>
        <span className="whg-admin-style__hint">
          Применяется сразу для этого браузера — сохранять форму не нужно.
        </span>
      </div>
      <div className="whg-admin-style__grid" role="radiogroup" aria-label="Стиль админки">
        {ADMIN_STYLE_OPTIONS.map((opt) => {
          const active = mode === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              className={`whg-admin-style__card${active ? ' whg-admin-style__card--active' : ''}`}
              onClick={() => select(opt.value)}
            >
              <span className="whg-admin-style__card-top">
                <span className="whg-admin-style__radio" aria-hidden="true" />
                <span className="whg-admin-style__card-title">{opt.title}</span>
                {opt.recommended && <span className="whg-admin-style__badge">Рекомендуется</span>}
              </span>
              <span className="whg-admin-style__card-desc">{opt.description}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
