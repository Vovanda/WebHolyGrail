'use client';

import { useEffect, useState } from 'react';

import type { BlockNode, SiteSettings } from 'contracts';
import { trackClientEvent } from '@/lib/observability/client-telemetry';

/**
 * RequestForm — форма заявки: имя, город, способ связи, сообщение.
 *
 * @remarks
 * Client-компонент по необходимости (R14): форма живёт состоянием — открыта или
 * свёрнута, отправляется, отправлена.
 *
 * Заявка уходит в CMS по `NEXT_PUBLIC_CMS_URL`. В проде это тот же домен, что и
 * сайт: nginx отдаёт `/api` в CMS, так что запрос остаётся same-origin и не
 * упирается в CORS.
 *
 * Одно поле на любой контакт: человек пишет телефон или почту, как ему удобнее.
 * Разделять их — значит заставлять выбирать и терять тех, кто закроет форму.
 */
export interface RequestFormData {
  readonly heading?: string;
  readonly description?: string;
  readonly requestType?: string;
  readonly collapsible?: boolean;
  readonly toggleLabel?: string;
  readonly submitLabel?: string;
  readonly successText?: string;
  readonly askCity?: boolean;
  readonly messageLabel?: string;
  /** Адрес страницы с политикой обработки данных. */
  readonly policyHref?: string;
  readonly consentLabel?: string;
  /** Якорь секции: по нему на форму ссылаются кнопки со страницы. */
  readonly anchor?: string;
  /** Кому адресована заявка — id специалиста или раскрытый документ. */
  readonly specialist?: { readonly id?: string | number } | string | number | null;
}

type Status = 'idle' | 'sending' | 'sent' | 'error';

export function RequestForm({
  node,
}: {
  readonly node: BlockNode & { data?: RequestFormData };
  readonly settings: SiteSettings;
}) {
  const data = node.data ?? {};
  const collapsible = data.collapsible ?? false;
  const anchorId = data.anchor || `form-${data.requestType ?? 'general'}`;
  const [open, setOpen] = useState(!collapsible);
  const [status, setStatus] = useState<Status>('idle');

  // Кнопка «Записаться» со страницы ведёт на #anchor. Если форма свёрнута, то
  // без этого человек попадает на заголовок и пустое место: полей на странице
  // просто нет. Раскрываем, когда пришли именно за этой формой — по ссылке с
  // той же страницы (hashchange) или по прямой ссылке из мессенджера.
  useEffect(() => {
    if (!collapsible) return;
    const openIfTargeted = () => {
      if (decodeURIComponent(window.location.hash.slice(1)) !== anchorId) return;
      setOpen(true);
      // Браузер уже проскроллил к свёрнутой секции; после раскрытия она стала
      // выше — возвращаем её в кадр целиком.
      requestAnimationFrame(() => {
        document.getElementById(anchorId)?.scrollIntoView({ block: 'start' });
      });
    };
    openIfTargeted();
    window.addEventListener('hashchange', openIfTargeted);
    return () => window.removeEventListener('hashchange', openIfTargeted);
  }, [collapsible, anchorId]);
  const specialistId =
    typeof data.specialist === 'object' && data.specialist
      ? String(data.specialist.id ?? '')
      : data.specialist
        ? String(data.specialist)
        : '';

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    setStatus('sending');
    const startedAt = performance.now();
    const formType = data.requestType ?? 'general';
    try {
      const cmsUrl = process.env['NEXT_PUBLIC_CMS_URL'] ?? '';
      const res = await fetch(`${cmsUrl}/api/form-submissions`, {
        method: 'POST',
        // Заявку шлёт посетитель. Без этого на одном домене с админкой уходила
        // кука редактора, а редактору создавать заявки закрыто - ответ 403.
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          formType,
          source: typeof window === 'undefined' ? '' : window.location.pathname,
          // specialistId кладём внутрь data: по нему CMS засчитывает заявку
          // конкретному специалисту.
          //
          // consent приходит из формы как 'on'; заменяем на отметку времени —
          // по закону нужно уметь показать, что согласие было и когда именно.
          data: {
            ...values,
            consent: values['consent'] ? new Date().toISOString() : '',
            ...(specialistId ? { specialistId } : {}),
          },
        }),
      });
      const durationMs = Math.round(performance.now() - startedAt);
      if (!res.ok) {
        trackClientEvent('error', 'funnel', 'form_submit', `Form submit failed (${res.status})`, {
          component: 'RequestForm',
          status: res.status,
          durationMs,
          meta: { formType, ok: false },
        });
        throw new Error(String(res.status));
      }
      trackClientEvent('info', 'funnel', 'form_submit', 'Form submitted', {
        component: 'RequestForm',
        status: res.status,
        durationMs,
        meta: { formType, ok: true },
      });
      setStatus('sent');
      form.reset();
    } catch (err) {
      if (!(err instanceof Error && /^\d{3}$/.test(err.message))) {
        trackClientEvent('error', 'funnel', 'form_submit', 'Form submit network error', {
          component: 'RequestForm',
          durationMs: Math.round(performance.now() - startedAt),
          meta: { formType, ok: false, networkError: true },
        });
      }
      setStatus('error');
    }
  }

  const field =
    'w-full rounded-md border border-border bg-bg px-3 py-2.5 text-ink outline-none placeholder:text-muted focus:border-accent';

  return (
    <section id={anchorId} className="block-space bg-bg scroll-mt-24">
      <div className="mx-auto max-w-content px-4 md:px-6">
        <h2 data-part="title" className="font-display text-2xl font-semibold text-ink md:text-3xl">
          {data.heading}
        </h2>
        {data.description && (
          <p data-part="subtitle" className="mt-2 text-muted">
            {data.description}
          </p>
        )}

        {collapsible && !open && (
          <button
            type="button"
            data-part="action"
            onClick={() => setOpen(true)}
            className="mt-4 inline-flex items-center gap-2 rounded-md border border-accent px-5 py-3 font-medium text-accent transition-colors hover:bg-accent hover:text-accent-fg"
            aria-expanded={false}
          >
            {data.toggleLabel ?? 'Оставить заявку'}
            <span aria-hidden="true">＋</span>
          </button>
        )}

        {open && (
          <form onSubmit={submit} className="mt-5 grid gap-3 md:max-w-xl">
            <input name="name" required placeholder="Как к вам обращаться" className={field} />
            {(data.askCity ?? true) && <input name="city" placeholder="Город" className={field} />}
            <input
              name="contact"
              required
              placeholder="Телефон или почта"
              className={field}
              aria-describedby="contact-hint"
            />
            <p id="contact-hint" className="-mt-1 text-sm text-muted">
              Как вам удобнее — позвоним или напишем.
            </p>
            <textarea
              name="message"
              rows={4}
              placeholder={data.messageLabel ?? 'Сообщение'}
              className={field}
            />

            {/* Галочка обязательная и снятая по умолчанию: согласие на
                обработку данных должно быть действием человека. Формулировка
                «отправляя форму, вы соглашаетесь» таким действием не считается.
                Отметку и время сохраняем вместе с заявкой — иначе подтвердить
                согласие потом нечем. */}
            <label className="flex items-start gap-2.5 text-sm text-muted">
              <input
                type="checkbox"
                name="consent"
                required
                className="mt-0.5 h-4 w-4 shrink-0 accent-[color:var(--color-accent)]"
              />
              <span>
                {data.consentLabel ?? 'Согласен на обработку персональных данных'}{' '}
                <a
                  href={data.policyHref ?? '/privacy'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-accent underline-offset-2 hover:underline"
                >
                  Политика обработки данных
                </a>
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={status === 'sending'}
                data-part="action"
                className="rounded-md bg-accent px-6 py-3 font-medium text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {status === 'sending' ? 'Отправляем…' : (data.submitLabel ?? 'Отправить')}
              </button>
              {status === 'sent' && (
                <span role="status" className="text-sm text-ink">
                  {data.successText ?? 'Заявка отправлена.'}
                </span>
              )}
              {status === 'error' && (
                <span role="alert" className="text-sm text-[color:var(--color-danger)]">
                  Не отправилось. Попробуйте ещё раз или напишите нам напрямую.
                </span>
              )}
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
