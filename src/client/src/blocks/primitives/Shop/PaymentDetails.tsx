import type { ShopSettings } from 'contracts';

import { CopyValueButton } from './CopyValueButton';

/**
 * PaymentDetails - куда платить по выставленному счёту.
 *
 * @remarks
 * Части: пояснение владельца «Как оплатить», реквизиты получателя, перевод по
 * СБП, номер карты. У всех номеров есть кнопка «Копировать», а у СБП и карты
 * выводится получатель (имя с инициалами), чтобы покупатель сверил перевод.
 * Показывается только заполненное; ничего не заполнено - компонента нет.
 */
const COPYABLE_PAYEE_LABELS = new Set(['ИНН', 'Расчётный счёт', 'БИК', 'Корр. счёт']);

export function PaymentDetails({
  shop,
  note,
}: {
  readonly shop: ShopSettings;
  readonly note?: string | null | undefined;
}) {
  const payee: [string, string][] = [
    ['Получатель', shop.payee.name],
    ['ИНН', shop.payee.inn],
    ['Расчётный счёт', shop.payee.account],
    ['Банк', shop.payee.bank],
    ['БИК', shop.payee.bik],
    ['Корр. счёт', shop.payee.corrAccount],
  ].filter((pair): pair is [string, string] => Boolean(pair[1]));

  const sbpRecipient = shop.sbp.recipient || shop.payee.name;
  const cardRecipient = shop.cardRecipient || shop.sbp.recipient || shop.payee.name;
  const hasSbp = Boolean(shop.sbp.phone);
  const hasCard = Boolean(shop.card);

  if (!note && payee.length === 0 && !hasSbp && !hasCard) return null;

  return (
    <div data-part="payment" className="grid gap-3 rounded-md bg-accent-soft p-3 text-sm text-ink">
      {note && (
        <p data-part="payment-note" className="whitespace-pre-line">
          {note}
        </p>
      )}
      {payee.length > 0 && (
        <dl
          data-part="payment-payee"
          className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1.5"
        >
          {payee.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted">{label}</dt>
              <dd className="flex flex-wrap items-center gap-2 tabular-nums break-all">
                <span>{value}</span>
                {COPYABLE_PAYEE_LABELS.has(label) && (
                  <CopyValueButton value={value} label={label} />
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {hasSbp && (
        <p data-part="payment-sbp" className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-muted">По СБП:</span>
          <span className="font-medium tabular-nums">{shop.sbp.phone}</span>
          <CopyValueButton value={shop.sbp.phone} label="номер телефона СБП" />
          {shop.sbp.bank && <span className="text-muted">· {shop.sbp.bank}</span>}
          {sbpRecipient && <span className="text-muted">· получатель: {sbpRecipient}</span>}
        </p>
      )}
      {hasCard && (
        <p data-part="payment-card" className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-muted">На карту:</span>
          <span className="font-medium tabular-nums">{shop.card}</span>
          <CopyValueButton value={shop.card} label="номер карты" />
          {cardRecipient && <span className="text-muted">· получатель: {cardRecipient}</span>}
        </p>
      )}
    </div>
  );
}
