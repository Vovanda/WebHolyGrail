'use client';

import { useState } from 'react';
import { trackClientEvent } from '@/lib/observability/client-telemetry';

import { ConfirmDialog } from './ConfirmDialog';
import { primaryButton, secondaryButton } from './ui';

type Action = 'cancel' | 'report' | 'decline';

/** Что делает кнопка: куда идёт запрос, как подписана и что спросить перед ним. */
const ACTIONS: Readonly<
  Record<
    Action,
    {
      readonly url: (invoiceId?: string) => string;
      readonly label: string;
      readonly primary: boolean;
      readonly confirm?: {
        readonly title: string;
        readonly text: string;
        readonly yes: string;
        readonly no: string;
        readonly reasonMode?: 'required' | 'optional';
        readonly reasonLabel?: string;
        readonly reasonPlaceholder?: string;
      };
    }
  >
> = {
  cancel: {
    url: () => '/internal/shop/orders/cancel',
    label: 'Отменить заказ',
    primary: false,
    confirm: {
      title: 'Отменить заказ?',
      text: 'Позиции вернутся на витрину. Отмену не вернуть - понадобится новый заказ.',
      yes: 'Отменить заказ',
      no: 'Не отменять',
      reasonMode: 'optional',
      reasonLabel: 'Причина отмены (необязательно)',
      reasonPlaceholder: 'Если хотите, напишите почему - это поможет нам стать лучше',
    },
  },
  report: {
    url: (id) => `/internal/shop/invoices/${id}/report`,
    label: 'Я оплатил',
    primary: true,
  },
  decline: {
    url: (id) => `/internal/shop/invoices/${id}/decline`,
    label: 'Отказаться от счёта',
    primary: false,
    confirm: {
      title: 'Отказаться от счёта?',
      text: 'Счёт будет аннулирован, продавец увидит причину и сможет выставить новый. Заказ при этом не отменяется.',
      yes: 'Отказаться',
      no: 'Оставить счёт',
      reasonMode: 'required',
      reasonLabel: 'Причина отказа *',
      reasonPlaceholder: 'Например: не подошла доставка, хочу изменить состав',
    },
  },
};

/** Отказ сервера словами: что случилось и что делать. */
const ERRORS: Readonly<Record<string, string>> = {
  money_held: 'По заказу уже есть оплата или вы сообщили о ней - отмените через продавца.',
  reason_required: 'Напишите причину отказа - продавец увидит её и сможет поправить счёт.',
};

/**
 * Действия покупателя на странице заказа: отменить заказ, «я оплатил», отказаться
 * от счёта.
 *
 * @remarks
 * Секрет заказа уходит заголовком через прокси сайта. Можно ли действие,
 * решает сервер по таблице переходов; кнопка показывается по состоянию, а
 * отказ сервера выводится словами. Необратимое спрашивает модалкой шаблона.
 */
export function OrderActions({
  token,
  action,
  invoiceId,
}: {
  readonly token: string;
  readonly action: Action;
  readonly invoiceId?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const spec = ACTIONS[action];

  const closeDialog = () => {
    setAsking(false);
    setReason('');
  };

  const fail = (code?: string) => {
    setAsking(false);
    setBusy(false);
    setError(ERRORS[code ?? ''] ?? 'Сейчас это недоступно. Обновите страницу.');
  };

  // busy снимается только при неудаче: при успехе страница перезагружается,
  // и до перезагрузки кнопки должны оставаться неактивными.
  const run = async () => {
    const trimmed = reason.trim();
    if (spec.confirm?.reasonMode === 'required' && !trimmed) return;
    setBusy(true);
    setError(null);
    try {
      const payload = trimmed ? { reason: trimmed } : {};
      const r = await fetch(spec.url(invoiceId), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Order-Secret': token },
        body: JSON.stringify(payload),
      });
      const eventName = action === 'report' ? 'invoice_confirm_paid' : `invoice_${action}`;
      if (r.ok) {
        trackClientEvent('info', 'shop', eventName, `Invoice action ${action} ok`, {
          component: 'OrderActions',
          status: r.status,
        });
        return window.location.reload();
      }
      trackClientEvent(
        r.status >= 500 ? 'error' : 'warn',
        'shop',
        eventName,
        `Invoice action ${action} failed`,
        {
          component: 'OrderActions',
          status: r.status,
        },
      );
      fail(((await r.json().catch(() => ({}))) as { error?: string }).error);
    } catch {
      trackClientEvent(
        'error',
        'shop',
        action === 'report' ? 'invoice_confirm_paid' : `invoice_${action}`,
        `Invoice action ${action} network error`,
        { component: 'OrderActions', meta: { networkError: true } },
      );
      fail();
    }
  };

  const needReason = spec.confirm?.reasonMode === 'required';

  return (
    <div className="inline-flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={busy}
        onClick={() => (spec.confirm ? setAsking(true) : void run())}
        className={spec.primary ? primaryButton : secondaryButton}
      >
        {spec.label}
      </button>
      {error && (
        <span role="alert" className="text-sm text-[color:var(--color-danger)]">
          {error}
        </span>
      )}
      {spec.confirm && (
        <ConfirmDialog
          open={asking}
          busy={busy}
          confirmDisabled={needReason && !reason.trim()}
          title={spec.confirm.title}
          text={spec.confirm.text}
          confirmLabel={spec.confirm.yes}
          cancelLabel={spec.confirm.no}
          onConfirm={() => void run()}
          onCancel={closeDialog}
        >
          {spec.confirm.reasonMode && (
            <label className="grid gap-1.5 text-sm text-ink">
              <span className="font-medium">{spec.confirm.reasonLabel}</span>
              <textarea
                rows={3}
                maxLength={200}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={spec.confirm.reasonPlaceholder}
                required={needReason}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
              />
            </label>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
