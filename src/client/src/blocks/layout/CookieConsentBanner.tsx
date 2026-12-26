'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

import { buildConsentState, readCookieConsent, writeCookieConsent } from '@/lib/cookie-consent';

/**
 * Компактная плашка согласия на cookie (фиксированный оверлей снизу, 0 CLS).
 *
 * @remarks
 * Один попап с выбором категорий (`обязательные`, `аналитика`, `маркетинг`).
 * Адаптирована под узкие экраны от 360px: все кнопки >= 44px по высоте,
 * поддержка клавиатуры (`:focus-visible`, `Esc` сворачивает настройки).
 */
export function CookieConsentBanner({ enabled }: { readonly enabled: boolean }) {
  const [visible, setVisible] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const saved = readCookieConsent();
    if (!saved) setVisible(true);
  }, [enabled]);

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  if (!enabled || !visible) return null;

  const save = (nextAnalytics: boolean, nextMarketing: boolean) => {
    writeCookieConsent(buildConsentState(nextAnalytics, nextMarketing));
    setVisible(false);
    setExpanded(false);
  };

  return (
    <div
      role="dialog"
      aria-label="Настройки cookie"
      className="fixed inset-x-0 bottom-0 z-[60] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4"
    >
      <div className="mx-auto w-full max-w-wide max-h-[90dvh] overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-4 shadow-lg text-ink">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <p className="text-xs sm:text-sm text-muted leading-relaxed">
            Мы используем cookie для работы сайта и, с вашего согласия, для аналитики и рекламы.{' '}
            <Link
              href="/privacy"
              className="text-ink underline underline-offset-2 hover:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Политика обработки данных
            </Link>
            .
          </p>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center shrink-0">
            <button
              type="button"
              onClick={() => save(true, true)}
              className="min-h-[44px] w-full sm:w-auto rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90 transition-opacity focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Принять всё
            </button>
            <button
              type="button"
              onClick={() => save(false, false)}
              className="min-h-[44px] w-full sm:w-auto rounded-lg border border-border bg-page-bg px-4 py-2 text-sm font-medium text-ink hover:bg-surface transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Отклонить
            </button>
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((prev) => !prev)}
              className="min-h-[44px] w-full sm:w-auto rounded-lg border border-border px-4 py-2 text-sm text-muted hover:text-ink transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {expanded ? 'Скрыть' : 'Настроить'}
            </button>
          </div>
        </div>

        {expanded && (
          <div className="mt-4 border-t border-border pt-4 flex flex-col gap-3">
            <label className="flex items-start gap-3 min-h-[44px] cursor-not-allowed opacity-80">
              <input
                type="checkbox"
                checked
                disabled
                className="mt-1 h-5 w-5 accent-accent shrink-0"
              />
              <span className="text-xs sm:text-sm leading-snug">
                <strong className="text-ink">Обязательные</strong> - нужны для работы сайта, корзины
                и безопасности. Всегда включены.
              </span>
            </label>

            <label className="flex items-start gap-3 min-h-[44px] cursor-pointer">
              <input
                type="checkbox"
                checked={analytics}
                onChange={(e) => setAnalytics(e.target.checked)}
                className="mt-1 h-5 w-5 accent-accent shrink-0"
              />
              <span className="text-xs sm:text-sm leading-snug text-muted">
                <strong className="text-ink">Аналитика</strong> - Яндекс.Метрика и Google Analytics
                для оценки посещаемости и улучшения сайта.
              </span>
            </label>

            <label className="flex items-start gap-3 min-h-[44px] cursor-pointer">
              <input
                type="checkbox"
                checked={marketing}
                onChange={(e) => setMarketing(e.target.checked)}
                className="mt-1 h-5 w-5 accent-accent shrink-0"
              />
              <span className="text-xs sm:text-sm leading-snug text-muted">
                <strong className="text-ink">Маркетинг</strong> - рекламные пиксели (например, VK
                Pixel) для оценки эффективности рекламы.
              </span>
            </label>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => save(analytics, marketing)}
                className="min-h-[44px] w-full sm:w-auto rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90 transition-opacity focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Сохранить выбор
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
