'use client';

import { Button, useConfig, useDocumentInfo } from '@payloadcms/ui';
import { formatAdminURL } from 'payload/shared';
import { useCallback, useEffect, useState } from 'react';

import {
  BUYER_STEP_TEXT,
  buyerStep,
  formatMoney,
  fromMoney,
  INVOICE_STATUS_LABELS,
  INVOICE_TOTAL_LABELS,
  ORDER_STATUS_LABELS,
  type BuyerOrderView,
  type ShopSettings,
} from 'contracts';

import { fetchJsonDedup } from './admin-fetch-dedup';

interface OrderPreviewPayload {
  readonly buyerView?: BuyerOrderView;
  readonly payment?: {
    readonly note: string | null;
    readonly shop: ShopSettings;
  };
}

const COPYABLE_PAYEE = new Set(['ИНН', 'Расчётный счёт', 'БИК', 'Корр. счёт']);

/**
 * Полноценное превью страницы заказа внизу формы — 1-в-1 то, что видит
 * покупатель по своей ссылке (`/order/<token>`), включая выставленные счета,
 * реквизиты оплаты с получателем и кнопками копирования или подсказку менеджеру,
 * если способы оплаты не настроены.
 */
export function OrderBuyerPreviewField() {
  const { id, collectionSlug } = useDocumentInfo();
  const { config } = useConfig();
  const [data, setData] = useState<OrderPreviewPayload | null>(null);

  const base = formatAdminURL({
    apiRoute: config.routes.api,
    path: `/shop/admin/orders/${id}`,
  });
  const adminURL = (path: `/${string}`) =>
    formatAdminURL({ adminRoute: config.routes.admin, path, includeBasePath: true });

  const load = useCallback(() => {
    if (!id || collectionSlug !== 'orders') return;
    void fetchJsonDedup<OrderPreviewPayload>(base, () =>
      fetch(base, { credentials: 'include', cache: 'no-store' }).then((r) =>
        r.ok ? (r.json() as Promise<OrderPreviewPayload>) : null,
      ),
    ).then((payload) => {
      if (payload !== null) setData(payload);
    });
  }, [base, collectionSlug, id]);

  useEffect(() => {
    load();
    const onPageShow = () => load();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') load();
    };
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [load]);

  const order = data?.buyerView;
  if (!id || collectionSlug !== 'orders' || !order) return null;

  const invoices = order.invoices.filter((i) => i.kind === 'invoice' && i.status !== 'voided');
  const voided = order.invoices.filter((i) => i.kind === 'invoice' && i.status === 'voided');
  const refunds = order.invoices.filter((i) => i.kind === 'refund' && i.status === 'paid');
  const held = order.invoices.reduce(
    (t, i) => (i.status === 'paid' ? t + (i.kind === 'refund' ? -1 : 1) * fromMoney(i.total) : t),
    0,
  );
  const paidSomething = held !== 0 || order.invoices.some((i) => i.status === 'reported');
  const canBuyerCancel = order.status === 'new' || (order.status === 'accepted' && !paidSomething);

  const paymentNote = data?.payment?.note ?? null;
  const shop = data?.payment?.shop;
  const payeePairs: [string, string][] = shop
    ? [
        ['Получатель', shop.payee.name],
        ['ИНН', shop.payee.inn],
        ['Расчётный счёт', shop.payee.account],
        ['Банк', shop.payee.bank],
        ['БИК', shop.payee.bik],
        ['Корр. счёт', shop.payee.corrAccount],
      ].filter((pair): pair is [string, string] => Boolean(pair[1]))
    : [];
  const sbpPhone = shop?.sbp.phone ?? '';
  const sbpBank = shop?.sbp.bank ?? '';
  const sbpRecipient = shop ? shop.sbp.recipient || shop.payee.name : '';
  const card = shop?.card ?? '';
  const cardRecipient = shop ? shop.cardRecipient || shop.sbp.recipient || shop.payee.name : '';
  const hasAnyPayment = Boolean(paymentNote || payeePairs.length > 0 || sbpPhone || card);

  return (
    <details open className="whg-buyer-sheet-wrap">
      <summary className="whg-buyer-sheet-wrap__summary">
        <span className="whg-buyer-sheet-wrap__title">Глазами покупателя</span>
        <span className="whg-buyer-sheet-wrap__badge">Только просмотр</span>
      </summary>

      <div className="whg-buyer-sheet">
        <h2 className="whg-buyer-sheet__title">{`Заказ № ${order.id}`}</h2>
        <p className="whg-buyer-sheet__status">
          {ORDER_STATUS_LABELS[order.status]}, от{' '}
          {new Date(order.createdAt).toLocaleDateString('ru-RU', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
        </p>
        <p className="whg-buyer-sheet__step">
          {BUYER_STEP_TEXT[buyerStep(order.status, invoices)]}
        </p>
        {order.cancelReason && (
          <p className="whg-buyer-sheet__cancel">{`Причина: ${order.cancelReason}`}</p>
        )}

        <div className="whg-buyer-sheet__keep-link">
          <p className="whg-buyer-sheet__keep-note">
            Сохраните ссылку: с другого устройства или после очистки браузера заказ, его счета и
            оплата открываются только по ней.
          </p>
          <div className="whg-buyer-sheet__mock-links" aria-hidden="true">
            <span className="whg-buyer-sheet__mock-muted">Скопировать ссылку</span>
            <span className="whg-buyer-sheet__mock-accent">Все мои заказы</span>
            <span className="whg-buyer-sheet__mock-accent">В каталог</span>
          </div>
        </div>

        <ul className="whg-buyer-sheet__lines">
          {order.lines.map((l, idx) => (
            <li key={`${l.offer}-${idx}`} className="whg-buyer-sheet__line">
              <div className="whg-buyer-sheet__line-text">
                <span className={l.removed ? 'whg-buyer-sheet__removed' : undefined}>
                  {`${l.title} × ${l.quantity}`}
                </span>
                {l.removed ? (
                  <span className="whg-buyer-sheet__line-note">{`Снята продавцом: ${l.removed}`}</span>
                ) : (
                  <>
                    {l.mode === 'request' && order.status === 'new' && (
                      <span className="whg-buyer-sheet__line-note">
                        По заявке: продавец подтвердит наличие
                      </span>
                    )}
                    {l.deposit && (
                      <span className="whg-buyer-sheet__line-note">
                        {`Бронь ${formatMoney(l.deposit)} за штуку - платится вперёд, входит в цену`}
                      </span>
                    )}
                  </>
                )}
              </div>
              <span
                className={`whg-buyer-sheet__sum${l.removed ? ' whg-buyer-sheet__removed' : ''}`}
              >
                {formatMoney(l.sum)}
              </span>
            </li>
          ))}
        </ul>

        <p className="whg-buyer-sheet__total">{`Итого: ${formatMoney(order.total)}`}</p>

        {canBuyerCancel && (
          <div className="whg-buyer-sheet__actions" aria-hidden="true">
            <span className="whg-buyer-btn whg-buyer-btn--outline">Отменить заказ</span>
          </div>
        )}

        {invoices.map((inv) => (
          <article key={inv.id} className="whg-buyer-invoice">
            <header className="whg-buyer-invoice__head">
              <h3 className="whg-buyer-invoice__title">
                {`${inv.purpose === 'deposit' ? 'Счёт на бронь' : 'Счёт'} № ${inv.id}`}
              </h3>
              <span
                className={
                  inv.overdue
                    ? 'whg-buyer-invoice__status whg-buyer-invoice__status--overdue'
                    : 'whg-buyer-invoice__status'
                }
              >
                {inv.overdue ? 'Срок оплаты прошёл' : INVOICE_STATUS_LABELS[inv.status]}
                {inv.dueAt && inv.status === 'issued'
                  ? ` · до ${new Date(inv.dueAt).toLocaleDateString('ru-RU')}`
                  : ''}
              </span>
            </header>

            <ul className="whg-buyer-invoice__lines">
              {inv.lines.map((l, idx) => (
                <li key={idx} className="whg-buyer-invoice__line">
                  <span>{l.discount ? `Скидка: ${l.title}` : `${l.title} × ${l.quantity}`}</span>
                  <span className="whg-buyer-sheet__sum">
                    {l.discount ? `−${formatMoney(l.sum)}` : formatMoney(l.sum)}
                  </span>
                </li>
              ))}
            </ul>

            <p className="whg-buyer-invoice__total">
              {`${INVOICE_TOTAL_LABELS[inv.status]}: ${formatMoney(inv.total)}`}
            </p>

            {inv.status === 'issued' && (
              <div className="whg-buyer-invoice__pay">
                {hasAnyPayment ? (
                  <div className="whg-buyer-payment">
                    {paymentNote && <p className="whg-buyer-payment__note">{paymentNote}</p>}
                    {payeePairs.length > 0 && (
                      <dl className="whg-buyer-payment__payee">
                        {payeePairs.map(([label, val]) => (
                          <div key={label} className="whg-buyer-payment__row">
                            <dt>{label}</dt>
                            <dd>
                              <span>{val}</span>
                              {COPYABLE_PAYEE.has(label) && (
                                <span className="whg-buyer-copy-chip" aria-hidden="true">
                                  Копировать
                                </span>
                              )}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    {sbpPhone && (
                      <p className="whg-buyer-payment__line">
                        <span className="whg-buyer-payment__muted">По СБП:</span>
                        <strong>{sbpPhone}</strong>
                        <span className="whg-buyer-copy-chip" aria-hidden="true">
                          Копировать
                        </span>
                        {sbpBank && (
                          <span className="whg-buyer-payment__muted">{`· ${sbpBank}`}</span>
                        )}
                        {sbpRecipient && (
                          <span className="whg-buyer-payment__muted">{`· получатель: ${sbpRecipient}`}</span>
                        )}
                      </p>
                    )}
                    {card && (
                      <p className="whg-buyer-payment__line">
                        <span className="whg-buyer-payment__muted">На карту:</span>
                        <strong>{card}</strong>
                        <span className="whg-buyer-copy-chip" aria-hidden="true">
                          Копировать
                        </span>
                        {cardRecipient && (
                          <span className="whg-buyer-payment__muted">{`· получатель: ${cardRecipient}`}</span>
                        )}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="whg-buyer-payment-warn">
                    <span>
                      Способы оплаты не заполнены — покупатель не увидит, куда переводить деньги
                      (СБП, карта или реквизиты банка).
                    </span>
                    <Button
                      el="anchor"
                      url={adminURL('/globals/site-settings')}
                      buttonStyle="secondary"
                      size="small"
                      margin={false}
                    >
                      {'Заполнить в «Настройки сайта -> Магазин»'}
                    </Button>
                  </div>
                )}

                <div className="whg-buyer-sheet__actions" aria-hidden="true">
                  <span className="whg-buyer-btn whg-buyer-btn--primary">Я оплатил</span>
                  <span className="whg-buyer-btn whg-buyer-btn--outline">Отказаться от счёта</span>
                </div>
              </div>
            )}
          </article>
        ))}

        {voided.map((inv) => (
          <p key={inv.id} className="whg-buyer-sheet__muted-note">
            {`${inv.purpose === 'deposit' ? 'Счёт на бронь' : 'Счёт'} № ${inv.id} на ${formatMoney(inv.total)} аннулирован${inv.voidReason ? `: ${inv.voidReason}` : '.'}`}
          </p>
        ))}

        {refunds.map((r) => (
          <p key={r.id} className="whg-buyer-sheet__muted-note">
            {`Возвращено ${formatMoney(r.total)}.`}
          </p>
        ))}
      </div>
    </details>
  );
}
