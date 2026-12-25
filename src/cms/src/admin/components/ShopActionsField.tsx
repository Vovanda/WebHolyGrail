'use client';

import { Button, useConfig, useDocumentInfo, useForm, useFormModified } from '@payloadcms/ui';
import { formatAdminURL } from 'payload/shared';
import { useCallback, useEffect, useState } from 'react';

import { formatMoney, type Money, toMoney, unitsToMicros } from 'contracts';

import { fetchJsonDedup } from './admin-fetch-dedup';
import {
  buildInvoiceActionItems,
  buildOrderActionItems,
  type ShopActionItem,
} from './shop-actions';
import { ShopActionDialog, type ShopDialogInput } from './ShopActionDialog';

/**
 * Кнопки переходов заказа и счёта рядом с «Сохранить» в шапке документа
 * (`admin.components.edit.beforeDocumentControls`).
 *
 * @remarks
 * Перед переходом, зависящим от формы (`Выставить`, `Принять`, `Выполнен` и др.),
 * несохранённые правки автоматически сохраняются через `useForm().submit()`.
 * Подтверждения и ввод причины идут через `ShopActionDialog` без браузерных алертов.
 */
const ERRORS: Record<string, string> = {
  money_held: 'По заказу получены деньги: сначала верните их счётом-возвратом.',
  quantity_locked: 'Количество позиции берётся из заказа.',
  forbidden: 'Сейчас это действие недоступно - обновите страницу.',
  reason_required: 'Напишите причину - покупатель увидит её на странице заказа.',
  shortage: 'Не хватило остатка: позицию уже купили по другому заказу.',
  last_line: 'Это последняя строка заказа - отмените заказ целиком.',
  invoice_exists: 'По заказу есть счёт: сначала аннулируйте его или удалите черновик.',
  payment_required: 'Сначала подтвердите оплату по основному счёту заказа.',
};

interface State {
  actions: string[];
  canInvoice?: boolean;
  canDeposit?: boolean;
  canDelete?: boolean;
  canRefund?: boolean;
  refundable?: Money;
}

interface PendingDialog {
  readonly item: ShopActionItem;
  readonly title: string;
  readonly description: string;
  readonly confirmLabel: string;
  readonly tone: 'primary' | 'danger';
  readonly input?: ShopDialogInput;
}

function parseRefundUnits(raw: string): number | null {
  const cleaned = raw.replace(/\s/g, '').replace(',', '.');
  if (!cleaned) return null;
  const units = Number(cleaned);
  return Number.isFinite(units) && units > 0 ? units : Number.NaN;
}

export function ShopActionsField() {
  const { id, collectionSlug } = useDocumentInfo();
  const { config } = useConfig();
  const { submit } = useForm();
  const modified = useFormModified();
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<PendingDialog | null>(null);

  const base = formatAdminURL({
    apiRoute: config.routes.api,
    path: `/shop/admin/${collectionSlug}/${id}`,
  });
  const adminURL = (path: `/${string}`) =>
    formatAdminURL({ adminRoute: config.routes.admin, path, includeBasePath: true });

  const loadState = useCallback(() => {
    if (!id || (collectionSlug !== 'orders' && collectionSlug !== 'invoices')) return;
    void fetchJsonDedup<State>(base, () =>
      fetch(base, { credentials: 'include', cache: 'no-store' }).then((r) =>
        r.ok ? (r.json() as Promise<State>) : null,
      ),
    ).then((s) => {
      if (s !== null) setState(s);
    });
  }, [base, collectionSlug, id]);

  useEffect(() => {
    loadState();
    const onPageShow = () => loadState();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') loadState();
    };
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [loadState]);

  if (!id || !state) return null;

  const items: ShopActionItem[] =
    collectionSlug === 'orders' ? buildOrderActionItems(state) : buildInvoiceActionItems(state);

  if (items.length === 0) return null;

  const send = async (item: ShopActionItem, body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      if (item.requiresSave && modified) {
        const saved = await submit({ disableSuccessStatus: true });
        if (!saved?.res?.ok) {
          setError('Не удалось сохранить правки формы - проверьте поля и попробуйте снова.');
          return;
        }
      }
      const r = await fetch(`${base}/${item.action}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await r.json().catch(() => ({}))) as {
        error?: string;
        id?: string | number;
        order?: string | number | null;
      };
      if (!r.ok) {
        setError(
          ERRORS[data.error ?? ''] ?? 'Не получилось. Обновите страницу и попробуйте снова.',
        );
        return;
      }
      setDialog(null);
      if (data.id !== undefined) {
        window.location.assign(adminURL(`/collections/invoices/${data.id}`));
      } else if (item.action === 'delete') {
        window.location.assign(
          adminURL(data.order ? `/collections/orders/${data.order}` : '/collections/invoices'),
        );
      } else {
        window.location.reload();
      }
    } finally {
      setBusy(false);
    }
  };

  const run = (item: ShopActionItem) => {
    setError(null);
    if (item.action === 'delete') {
      setDialog({
        item,
        title: 'Удалить черновик счёта?',
        description:
          'Черновик будет удалён безвозвратно. После этого можно завести новый счёт из заказа.',
        confirmLabel: 'Удалить черновик',
        tone: 'danger',
      });
      return;
    }
    if (item.action === 'cancel' || item.action === 'void') {
      setDialog({
        item,
        title: item.action === 'cancel' ? 'Отменить заказ?' : 'Аннулировать счёт?',
        description:
          'Причина для покупателя — он увидит её на странице заказа. Для себя пишите в заметку менеджера.',
        confirmLabel: item.label,
        tone: 'danger',
        input: {
          label: 'Причина для покупателя *',
          placeholder: 'Например: нет в наличии, ошибка в счёте',
          required: true,
          multiline: true,
          maxLength: 200,
        },
      });
      return;
    }
    if (item.action === 'refund') {
      const refundable = state.refundable;
      if (!refundable) return;
      setDialog({
        item,
        title: 'Создать счёт-возврат',
        description: `Оставьте поле пустым, чтобы вернуть всё, что осталось: ${formatMoney(refundable)}.`,
        confirmLabel: 'Создать возврат',
        tone: 'primary',
        input: {
          label: 'Сумма возврата, ₽ (необязательно)',
          placeholder: formatMoney(refundable),
          required: false,
          validate: (raw) => {
            const parsed = parseRefundUnits(raw);
            return Number.isNaN(parsed) ? 'Укажите число больше нуля.' : null;
          },
        },
      });
      return;
    }
    void send(item, {});
  };

  const confirmDialog = (value: string) => {
    if (!dialog) return;
    const { item } = dialog;
    if (item.action === 'cancel' || item.action === 'void') {
      void send(item, { reason: value });
      return;
    }
    if (item.action === 'refund' && state.refundable) {
      const parsed = parseRefundUnits(value);
      const body =
        parsed !== null && !Number.isNaN(parsed)
          ? { amount: toMoney(unitsToMicros(parsed), state.refundable.currency) }
          : {};
      void send(item, body);
      return;
    }
    void send(item, {});
  };

  return (
    <div className="whg-shop-bar" role="group" aria-label="Действия с документом">
      <div className="whg-shop-bar__actions">
        {items.map((item) => (
          <Button
            key={item.action}
            {...(item.tone === 'danger' ? { className: 'whg-shop-btn--danger' } : {})}
            buttonStyle={item.tone === 'primary' ? 'primary' : 'secondary'}
            size="medium"
            margin={false}
            disabled={busy}
            onClick={() => run(item)}
          >
            {item.label}
          </Button>
        ))}
      </div>
      {error && (
        <p className="whg-shop-bar__error" role="alert">
          {error}
        </p>
      )}
      <ShopActionDialog
        open={dialog !== null}
        title={dialog?.title ?? ''}
        description={dialog?.description}
        confirmLabel={dialog?.confirmLabel ?? 'Подтвердить'}
        tone={dialog?.tone ?? 'primary'}
        busy={busy}
        input={dialog?.input}
        onConfirm={confirmDialog}
        onCancel={() => setDialog(null)}
      />
    </div>
  );
}
