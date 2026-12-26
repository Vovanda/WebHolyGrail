'use client';

import { useEffect } from 'react';
import Link from 'next/link';

import { trackClientError } from '@/lib/observability/client-telemetry';

/**
 * Корневой React Error Boundary сегмента (`error.tsx`, ADR-009).
 *
 * @remarks
 * Отправляет структурированный репорт `client-ux` / `error` в `/internal/telemetry`
 * и показывает экран восстановления на токенах темы (R2) с возвратом на главную.
 */
export default function RouteError({
  error,
  reset,
}: {
  readonly error: Error & { readonly digest?: string };
  readonly reset: () => void;
}) {
  useEffect(() => {
    trackClientError('error-boundary', 'react_error_boundary', error);
  }, [error]);

  return (
    <section
      role="alert"
      className="bg-page-bg text-ink min-h-[70vh] py-20 md:py-28 text-center px-4 flex items-center justify-center"
    >
      <div className="mx-auto max-w-content">
        <div className="font-display text-5xl md:text-6xl font-semibold text-accent">Ошибка</div>
        <h1 className="mt-4 font-display text-h3 md:text-h2 font-semibold text-ink">
          Что-то пошло не так
        </h1>
        <p className="mt-3 text-muted">
          Мы уже записали информацию о сбое. Попробуйте обновить блок или вернуться на главную.
        </p>
        {error.digest && (
          <p className="mt-3 font-mono text-xs text-muted">Код события: {error.digest}</p>
        )}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-11 items-center px-5 py-2.5 rounded-md bg-accent text-accent-fg text-sm font-medium hover:bg-accent-hover transition-colors focus-visible:outline-2 focus-visible:outline-accent"
          >
            Попробовать снова
          </button>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center px-5 py-2.5 rounded-md border border-border bg-surface text-ink text-sm font-medium hover:bg-surface-hover transition-colors focus-visible:outline-2 focus-visible:outline-accent"
          >
            На главную
          </Link>
        </div>
      </div>
    </section>
  );
}
