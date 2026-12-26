'use client';

import { useEffect } from 'react';

import { trackClientError } from '@/lib/observability/client-telemetry';

/**
 * Аварийный корневой Error Boundary (`global-error.tsx`, ADR-009).
 *
 * @remarks
 * Срабатывает при падении самого `RootLayout`, поэтому обязан рендерить
 * собственные `<html>` и `<body>`. Стили держит на CSS-переменных с безопасным
 * системным фолбэком, чтобы экран оставался читаемым даже при сбое CSS.
 */
export default function GlobalError({
  error,
  reset,
}: {
  readonly error: Error & { readonly digest?: string };
  readonly reset: () => void;
}) {
  useEffect(() => {
    trackClientError('error-boundary', 'react_global_error', error);
  }, [error]);

  return (
    <html lang="ru">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          padding: '24px',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          background: 'var(--color-page-bg, #ffffff)',
          color: 'var(--color-ink, #111827)',
        }}
      >
        <main role="alert" style={{ maxWidth: 480, textAlign: 'center' }}>
          <h1 style={{ fontSize: '1.75rem', margin: '0 0 12px' }}>Произошёл сбой страницы</h1>
          <p style={{ margin: '0 0 16px', opacity: 0.78, lineHeight: 1.5 }}>
            Мы уже зафиксировали ошибку. Попробуйте повторить загрузку или перейти на главную.
          </p>
          {error.digest && (
            <p
              style={{
                margin: '0 0 20px',
                fontFamily: 'monospace',
                fontSize: '0.8rem',
                opacity: 0.7,
              }}
            >
              Код события: {error.digest}
            </p>
          )}
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={reset}
              style={{
                minHeight: 44,
                padding: '10px 20px',
                borderRadius: 6,
                border: 'none',
                cursor: 'pointer',
                background: 'var(--color-accent, #2563eb)',
                color: 'var(--color-accent-fg, #ffffff)',
                fontWeight: 600,
              }}
            >
              Повторить
            </button>
            <a
              href="/"
              style={{
                minHeight: 44,
                padding: '10px 20px',
                borderRadius: 6,
                border: '1px solid var(--color-border, #d1d5db)',
                color: 'inherit',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              На главную
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
