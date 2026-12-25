'use client';

import { Button, useConfig, useDocumentInfo } from '@payloadcms/ui';
import { formatAdminURL } from 'payload/shared';
import { useCallback, useEffect, useState } from 'react';

import {
  formatMoney,
  INVOICE_STATUS_LABELS,
  ORDER_STATUS_LABELS,
  type InvoiceKind,
  type InvoicePurpose,
  type InvoiceStatus,
  type Money,
  type OrderStatus,
} from 'contracts';

import { fetchJsonDedup, invalidateFetchDedup } from './admin-fetch-dedup';
import { ShopActionDialog } from './ShopActionDialog';

interface OrderInvoiceRow {
  readonly id: string;
  readonly kind: InvoiceKind;
  readonly purpose: InvoicePurpose;
  readonly status: InvoiceStatus;
  readonly overdue: boolean;
  readonly dueAt: string | null;
  readonly total: Money;
}

interface OrderAdminState {
  readonly status: OrderStatus;
  readonly buyerUrl?: string | null;
  readonly removable?: readonly { readonly index: number; readonly title: string }[];
  readonly invoices?: readonly OrderInvoiceRow[];
}

function invoiceKindLabel(inv: Pick<OrderInvoiceRow, 'kind' | 'purpose'>): string {
  if (inv.kind === 'refund') return 'Возврат';
  return inv.purpose === 'deposit' ? 'Счёт на бронь' : 'Счёт';
}

function formatDue(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('ru-RU');
}

/**
 * Операционная панель заказа вверху формы: номер, копирование живой ссылки
 * покупателя в один клик, все счета заказа и снятие строк.
 */
export function OrderSummaryPanel() {
  const { id, collectionSlug } = useDocumentInfo();
  const { config } = useConfig();
  const [state, setState] = useState<OrderAdminState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [buyerUrl, setBuyerUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [rotateOpen, setRotateOpen] = useState(false);
  const [removingLine, setRemovingLine] = useState<{ index: number; title: string } | null>(null);

  const base = formatAdminURL({
    apiRoute: config.routes.api,
    path: `/shop/admin/orders/${id}`,
  });
  const adminURL = (path: `/${string}`) =>
    formatAdminURL({ adminRoute: config.routes.admin, path, includeBasePath: true });

  const loadState = useCallback(
    (force = false) => {
      if (!id || collectionSlug !== 'orders') return;
      if (force) invalidateFetchDedup(base);
      void fetchJsonDedup<OrderAdminState>(base, () =>
        fetch(base, { credentials: 'include', cache: 'no-store' }).then((r) =>
          r.ok ? (r.json() as Promise<OrderAdminState>) : null,
        ),
      ).then((s) => {
        if (!s) return;
        setState(s);
        if (typeof s.buyerUrl === 'string') setBuyerUrl(s.buyerUrl);
      });
    },
    [base, collectionSlug, id],
  );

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

  if (!id || collectionSlug !== 'orders' || !state) return null;

  const invoices = state.invoices ?? [];
  const removable = state.removable ?? [];
  const activeUrl = buyerUrl ?? state.buyerUrl ?? null;

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const reissueLink = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`${base}/reissue-link`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const data = (await r.json().catch(() => ({}))) as { url?: string };
      if (!r.ok || !data.url) {
        setError('Не удалось создать ссылку - обновите страницу и попробуйте снова.');
        return;
      }
      setBuyerUrl(data.url);
      setRotateOpen(false);
      await copyUrl(data.url);
    } finally {
      setBusy(false);
    }
  };

  const confirmRemoveLine = async (reason: string) => {
    if (!removingLine) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`${base}/remove-line`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ line: removingLine.index, reason }),
      });
      if (!r.ok) {
        setError('Не удалось снять строку - обновите страницу и попробуйте снова.');
        return;
      }
      setRemovingLine(null);
      window.location.reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="whg-order-panel" aria-label={`Сводка заказа №${id}`}>
      <div className="whg-order-panel__head">
        <div className="whg-order-panel__id">
          <span>{`Заказ №${id}`}</span>
          <span className="whg-order-panel__status">
            {ORDER_STATUS_LABELS[state.status] ?? state.status}
          </span>
        </div>
        <div className="whg-order-panel__head-actions">
          {activeUrl ? (
            <>
              <Button
                type="button"
                buttonStyle="primary"
                size="small"
                margin={false}
                disabled={busy}
                onClick={() => void copyUrl(activeUrl)}
              >
                {copied ? 'Ссылка скопирована' : 'Скопировать ссылку покупателя'}
              </Button>
              <Button
                type="button"
                buttonStyle="secondary"
                size="small"
                margin={false}
                disabled={busy}
                onClick={() => setRotateOpen(true)}
              >
                Сменить ссылку
              </Button>
            </>
          ) : (
            <Button
              type="button"
              buttonStyle="primary"
              size="small"
              margin={false}
              disabled={busy}
              onClick={() => void reissueLink()}
            >
              Создать ссылку покупателя
            </Button>
          )}
        </div>
      </div>

      {activeUrl && (
        <div className="whg-order-link-box">
          <input
            type="text"
            className="whg-order-link-box__input"
            readOnly
            value={activeUrl}
            aria-label="Ссылка заказа для покупателя"
            onFocus={(e) => e.currentTarget.select()}
          />
          <Button
            el="anchor"
            url={activeUrl}
            newTab
            buttonStyle="secondary"
            size="small"
            margin={false}
          >
            Открыть
          </Button>
        </div>
      )}

      {invoices.length > 0 && (
        <div className="whg-order-invoices">
          <h4 className="whg-order-section-title">Счета заказа</h4>
          <div className="whg-order-invoices__list">
            {invoices.map((inv) => {
              const due = formatDue(inv.dueAt);
              return (
                <a
                  key={inv.id}
                  className="whg-order-invoice-row"
                  href={adminURL(`/collections/invoices/${inv.id}`)}
                >
                  <span className="whg-order-invoice-row__meta">
                    <strong>{`${invoiceKindLabel(inv)} №${inv.id}`}</strong>
                    <span className="whg-order-invoice-row__badge">
                      {INVOICE_STATUS_LABELS[inv.status] ?? inv.status}
                    </span>
                    {inv.overdue && (
                      <span className="whg-order-invoice-row__badge whg-order-invoice-row__badge--overdue">
                        Просрочен
                      </span>
                    )}
                    {due && <span>{`до ${due}`}</span>}
                  </span>
                  <span className="whg-order-invoice-row__total">{formatMoney(inv.total)}</span>
                </a>
              );
            })}
          </div>
        </div>
      )}

      {removable.length > 0 && (
        <div className="whg-order-removable">
          <h4 className="whg-order-section-title">
            Снять строку (остаток вернётся, покупатель увидит причину)
          </h4>
          <div className="whg-order-removable__list">
            {removable.map((l) => (
              <Button
                key={l.index}
                type="button"
                buttonStyle="secondary"
                size="small"
                margin={false}
                disabled={busy}
                onClick={() => setRemovingLine(l)}
              >
                {`Снять: ${l.title}`}
              </Button>
            ))}
          </div>
        </div>
      )}

      {error && (
        <p className="whg-order-panel__error" role="alert">
          {error}
        </p>
      )}

      <ShopActionDialog
        open={rotateOpen}
        title="Сменить ссылку заказа?"
        description="Появится новая ссылка и сразу скопируется в буфер. Прежняя ссылка перестанет открываться."
        confirmLabel="Сменить ссылку"
        tone="danger"
        busy={busy}
        onConfirm={() => void reissueLink()}
        onCancel={() => setRotateOpen(false)}
      />

      <ShopActionDialog
        open={removingLine !== null}
        title={removingLine ? `Снять «${removingLine.title}»?` : 'Снять строку'}
        description="Остаток вернётся на витрину, а покупатель увидит строку зачёркнутой с этой причиной."
        confirmLabel="Снять строку"
        tone="danger"
        busy={busy}
        input={{
          label: 'Причина для покупателя *',
          defaultValue: 'Нет в наличии',
          placeholder: 'Например: нет в наличии',
          required: true,
          multiline: true,
          maxLength: 200,
        }}
        onConfirm={(reason) => void confirmRemoveLine(reason)}
        onCancel={() => setRemovingLine(null)}
      />
    </section>
  );
}
