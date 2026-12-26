/**
 * Магазин: автоматы заказа и счёта (docs/whg/43-shop.md).
 *
 * @remarks
 * Переходы - только здесь. Коллекции, ручки и кнопки админки спрашивают эту
 * таблицу, своих правил «откуда куда» не держат: иначе правило живёт в трёх
 * местах и расходится.
 *
 * Участник - роль, а не человек: покупатель узнаётся по секретной ссылке
 * заказа, менеджер - редактор, система - плановая задача или уведомление
 * платёжного сервиса.
 *
 * Деньги внутри - целые микроединицы основной валюты учёта (`Micros`); наружу,
 * в то, что видит сайт, они выходят только объектом `Money` (docs/adr/002-money.md).
 */

import {
  checkPhone,
  DEFAULT_PHONE_FORMAT,
  isPhoneFormat,
  PHONE_FORMATS,
  type PhoneFormatKey,
} from './phone';
import type { CatalogItem, Characteristic, Facet, SortKey, SpecValue } from './catalog';
import type { SectionNode } from './catalog-tree';
import { fromMoney, type Micros, type Money } from './money';

export type Actor = 'buyer' | 'manager' | 'system';

export type OrderStatus = 'new' | 'accepted' | 'done' | 'cancelled';
export type OrderAction = 'accept' | 'complete' | 'cancel';

/**
 * Счёт на оплату или счёт-возврат.
 *
 * @remarks
 * Возврат денег - свой документ, как кредит-нота в Odoo: оплаченный счёт так и
 * остаётся оплаченным, и факт, что деньги приходили, не теряется. Оплаченный
 * возврат значит «деньги отправлены покупателю».
 */
export type InvoiceKind = 'invoice' | 'refund';
export type InvoiceStatus = 'draft' | 'issued' | 'reported' | 'paid' | 'voided';

/**
 * Зачем выставлен счёт на оплату: бронь (задаток) или оплата позиций.
 *
 * @remarks
 * Счёт на бронь доступа к видео не выдаёт: бронь закрепляет позицию, а не
 * продаёт её. Основной счёт после брони берёт за позицию цену минус бронь.
 */
export type InvoicePurpose = 'payment' | 'deposit';
export type InvoiceAction = 'issue' | 'report' | 'confirm' | 'reject' | 'void' | 'decline';

export interface Transition<S extends string> {
  readonly from: readonly S[];
  readonly to: S;
  readonly actors: readonly Actor[];
}

/**
 * Таблица переходов заказа (сквозная разметка сценариев `[SHOP-O*]`).
 *
 * - `[SHOP-O1]` `new -> accepted` (`accept`, `manager`)
 * - `[SHOP-O2]` `accepted -> done` (`complete`, `manager`; требует оплаты или `total <= 0`)
 * - `[SHOP-O3]` `new|accepted -> cancelled` (`cancel`; `system` только из `new`, `heldAmount === 0`)
 * - `[SHOP-O4]` конечные состояния `done`/`cancelled` не имеют исходящих переходов
 * - `[SHOP-O5]` удержание остатка: `cart` с `new`, `request` с `accepted`, `cancelled` возвращает
 */
export const ORDER_TRANSITIONS: Readonly<Record<OrderAction, Transition<OrderStatus>>> = {
  // [SHOP-O1]
  accept: { from: ['new'], to: 'accepted', actors: ['manager'] },
  // [SHOP-O2]
  complete: { from: ['accepted'], to: 'done', actors: ['manager'] },
  // [SHOP-O3]
  cancel: { from: ['new', 'accepted'], to: 'cancelled', actors: ['manager', 'buyer', 'system'] },
};

/**
 * Кто отменяет только непринятый заказ.
 *
 * @remarks
 * Принятый заказ менеджер уже считает и везёт. Система отменяет новый заказ,
 * который не приняли за {@link STALE_ORDER_HOURS} часов: иначе оформленный
 * ради шутки заказ держит штучную позицию (щенка) вне витрины без срока.
 */
/**
 * Как позицию покупают: корзиной - остаток списывается при оформлении; заявкой -
 * при принятии заказа менеджером.
 *
 * @remarks
 * Заявка нужна там, где продавец сначала решает, кому продать: щенок, место на
 * курсе. Пока заявку не приняли, позиция остаётся на витрине для других, и
 * шуточный заказ не снимает её с продажи (#156).
 */
export type HowToBuy = 'cart' | 'request';
export const HOW_TO_BUY: readonly HowToBuy[] = ['cart', 'request'];

/** [SHOP-O5] Держит ли строка заказа остаток позиции в этом состоянии заказа. */
export function holdsStock(mode: HowToBuy, status: OrderStatus): boolean {
  if (status === 'cancelled') return false;
  return mode === 'cart' || status !== 'new';
}

/**
 * Что сделать с остатком при переходе заказа: какие строки списать, какие вернуть.
 *
 * @remarks
 * Оформление - переход из «ничего не держит» (`null`) в «новый». Сценарии
 * берут списание и возврат только отсюда: правило, кто держит остаток, живёт
 * в одном месте - {@link holdsStock}.
 */
export function stockMoves<L extends { readonly mode: HowToBuy }>(
  lines: readonly L[],
  from: OrderStatus | null,
  to: OrderStatus,
): { readonly take: L[]; readonly giveBack: L[] } {
  const held = (l: L, s: OrderStatus | null) => s !== null && holdsStock(l.mode, s);
  return {
    take: lines.filter((l) => !held(l, from) && held(l, to)),
    giveBack: lines.filter((l) => held(l, from) && !held(l, to)),
  };
}

/**
 * Кто отменяет только новый заказ: система - по сроку принятия.
 *
 * @remarks
 * Покупатель отменяет и принятый, пока по заказу нет оплат и заявленных оплат:
 * это проверяет сценарий по счетам заказа.
 */
export const CANCEL_FROM_NEW_ONLY: readonly Actor[] = ['system'];
export const STALE_ORDER_HOURS = 72;

/**
 * Таблица переходов счёта (сквозная разметка сценариев `[SHOP-I*]`).
 *
 * - `[SHOP-I1]` `draft -> issued` (`issue`, `manager`)
 * - `[SHOP-I2]` `issued -> reported` (`report`, `buyer`, только `kind: 'invoice'`)
 * - `[SHOP-I3]` `issued|reported -> paid` (`confirm`, `manager|system`)
 * - `[SHOP-I4]` `reported -> issued` (`reject`, `manager`, счёт остаётся оплачиваемым)
 * - `[SHOP-I5]` `issued|reported -> voided` (`void`, `manager`)
 * - `[SHOP-I6]` `issued -> voided` (`decline`, `buyer`, только `kind: 'invoice'`)
 * - `[SHOP-I7]` конечные `paid`/`voided` без выходов; `overdue` вычисляется (`issued && dueAt < now`)
 * - `[SHOP-I8]` возврат только к оплаченному счёту, сумма живых возвратов `<=` сумме счёта
 */
export const INVOICE_TRANSITIONS: Readonly<Record<InvoiceAction, Transition<InvoiceStatus>>> = {
  // [SHOP-I1]
  issue: { from: ['draft'], to: 'issued', actors: ['manager'] },
  // [SHOP-I2]
  report: { from: ['issued'], to: 'reported', actors: ['buyer'] },
  // [SHOP-I3] Деньги нашёл менеджер в выписке или прислал платёжный сервис.
  confirm: { from: ['issued', 'reported'], to: 'paid', actors: ['manager', 'system'] },
  // [SHOP-I4]
  reject: { from: ['reported'], to: 'issued', actors: ['manager'] },
  // [SHOP-I5]
  void: { from: ['issued', 'reported'], to: 'voided', actors: ['manager'] },
  // [SHOP-I6] Покупатель отказался от выставленного счёта; заявленную оплату сверяет менеджер.
  decline: { from: ['issued'], to: 'voided', actors: ['buyer'] },
};

/** «Я оплатил» и отказ бывают только у счёта на оплату: о возврате покупатель не заявляет. */
export const REPORT_KINDS: readonly InvoiceKind[] = ['invoice'];

export const ORDER_FINAL: readonly OrderStatus[] = ['done', 'cancelled'];
export const INVOICE_FINAL: readonly InvoiceStatus[] = ['paid', 'voided'];
/** Счета, которые отмена заказа аннулирует сама; черновики удаляются. */
export const INVOICE_OPEN: readonly InvoiceStatus[] = ['issued', 'reported'];

/** [SHOP-O1..O4] Можно ли участнику сделать действие с заказом в этом состоянии. */
export function canOrder(status: OrderStatus, action: OrderAction, actor: Actor): boolean {
  const t = ORDER_TRANSITIONS[action];
  if (!t.from.includes(status) || !t.actors.includes(actor)) return false;
  if (action === 'cancel' && CANCEL_FROM_NEW_ONLY.includes(actor)) return status === 'new';
  return true;
}

/**
 * [SHOP-O2] Можно ли отметить заказ выполненным (отгружен / передан в доставку / выдан доступ).
 *
 * @remarks
 * Показывается и разрешается только после ручной отметки «Оплата получена» на
 * основном счёте (либо для бесплатного заказа с итогом 0 ₽). Оплаченной брони
 * недостаточно: сначала выставляется и оплачивается основной счёт.
 */
export function canCompleteOrder(
  order: { readonly status: OrderStatus; readonly total: Micros },
  invoices: readonly {
    readonly kind: InvoiceKind;
    readonly purpose: InvoicePurpose;
    readonly status: InvoiceStatus;
  }[],
): boolean {
  if (order.status !== 'accepted') return false;
  if (order.total <= 0) return true;
  return invoices.some(
    (i) => i.kind === 'invoice' && i.purpose === 'payment' && i.status === 'paid',
  );
}

/** [SHOP-I1..I7] Можно ли участнику сделать действие со счётом этого вида в этом состоянии. */
export function canInvoice(
  status: InvoiceStatus,
  action: InvoiceAction,
  actor: Actor,
  kind: InvoiceKind = 'invoice',
): boolean {
  const t = INVOICE_TRANSITIONS[action];
  if (!t.from.includes(status) || !t.actors.includes(actor)) return false;
  if (action === 'report' || action === 'decline') return REPORT_KINDS.includes(kind);
  return true;
}

/**
 * [SHOP-I7] Просрочен ли счёт.
 *
 * @remarks
 * Не состояние, а вычисление, как фильтр Overdue в Odoo и флаг у Shopify:
 * срок прошёл, а оплаты нет. Оплатить просроченный можно так же, как любой
 * выставленный, поэтому отдельное состояние и плановая задача ничего не дают.
 */
export function isOverdue(
  invoice: { status: InvoiceStatus; dueAt?: string | null | undefined },
  now: Date,
): boolean {
  if (invoice.status !== 'issued' || !invoice.dueAt) return false;
  return new Date(invoice.dueAt).getTime() < now.getTime();
}

/**
 * Деньги покупателя у продавца по заказу: оплаченные счета минус оплаченные возвраты.
 *
 * @remarks
 * Заказ отменяется только при нуле (И-6): полученное по заказу сначала
 * возвращается счётом-возвратом.
 */
export function heldAmount(
  invoices: readonly { kind: InvoiceKind; status: InvoiceStatus; total: Micros }[],
): Micros {
  return invoices.reduce(
    (sum, i) => (i.status === 'paid' ? sum + (i.kind === 'refund' ? -i.total : i.total) : sum),
    0,
  );
}

/**
 * [SHOP-I8] Сколько ещё можно вернуть по счёту: сумма счёта минус живые возвраты к нему.
 *
 * @remarks
 * Возвратов может быть несколько - деньги возвращают частями. Аннулированный
 * возврат не считается: его не было.
 */
export function refundable(
  invoiceTotal: Micros,
  refunds: readonly { status: InvoiceStatus; total: Micros }[],
): Micros {
  return (
    invoiceTotal - refunds.filter((r) => r.status !== 'voided').reduce((t, r) => t + r.total, 0)
  );
}

/* ───────────────────────── Корзина и сборка заказа ───────────────────────── */

export interface CartLine {
  readonly offer: number;
  readonly quantity: number;
}

/** Позиция глазами сборки заказа: только то, что из базы нужно для строки. */
export interface OfferSnapshot {
  readonly id: number;
  readonly title: string;
  /** Пусто - «цена по запросу», в заказ не идёт. */
  readonly price: Micros | null;
  /** Пусто - без ограничений. */
  readonly stock: number | null;
  readonly howToBuy: HowToBuy;
  /** Бронь за единицу: часть цены, которую платят вперёд; пусто - без брони. */
  readonly deposit: Micros | null;
  /** Цена по прайсу, когда действует акция; без акции пусто. */
  readonly listPrice?: Micros | null;
}

/**
 * Цена позиции сейчас: акционная, пока акция идёт и она ниже цены по прайсу (ADR-007).
 *
 * @remarks
 * Это шаг «скидка позиции» из слоёв цены: одна фиксированная акционная цена со сроком.
 * Покупатель видит цену по прайсу зачёркнутой рядом с акционной; строка заказа несёт
 * акционную цену и цену по прайсу - через месяц видно, откуда взялась сумма.
 */
export function currentPrice(
  list: Micros | null,
  promo: Micros | null,
  promoUntil: string | null,
  now: Date,
): { readonly price: Micros | null; readonly listPrice: Micros | null } {
  const running = promoUntil === null || new Date(promoUntil).getTime() > now.getTime();
  return list !== null && promo !== null && promo > 0 && promo < list && running
    ? { price: promo, listPrice: list }
    : { price: list, listPrice: null };
}

export interface OrderLine {
  readonly offer: number;
  readonly title: string;
  readonly quantity: number;
  readonly price: Micros;
  readonly sum: Micros;
  readonly mode: HowToBuy;
  /** Бронь за единицу на момент заказа: меньше цены и больше нуля, иначе пусто. */
  readonly deposit: Micros | null;
  /** Строку снял менеджер - здесь причина для покупателя; живая строка - пусто. */
  readonly removed?: string | null;
  /** Цена по прайсу на момент заказа, если позиция шла по акции. */
  readonly listPrice?: Micros | null;
}

/** В каких состояниях заказа менеджер снимает строку. */
export const LINE_REMOVE_FROM: readonly OrderStatus[] = ['new', 'accepted'];

/** Строки, которые остаются в заказе: снятые не продаются и в счёт не идут. */
export const liveLines = <L extends { readonly removed?: string | null }>(
  lines: readonly L[],
): L[] => lines.filter((l) => !l.removed);

/** Итог заказа: сумма живых строк. */
export const orderTotal = (lines: readonly OrderLine[]): Micros =>
  liveLines(lines).reduce((t, l) => t + l.sum, 0);

/**
 * Снять строку заказа с причиной.
 *
 * @remarks
 * Строка остаётся в заказе помеченной: покупатель видит её зачёркнутой с причиной.
 * Последнюю живую строку не снимают - такой заказ отменяют. `giveBack` - строка,
 * чей остаток возвращается: только если она его держала в этом состоянии.
 */
export function removeOrderLine(
  status: OrderStatus,
  lines: readonly OrderLine[],
  index: number,
  reason: string,
):
  | {
      readonly ok: true;
      readonly lines: OrderLine[];
      readonly total: Micros;
      readonly giveBack: OrderLine[];
    }
  | { readonly ok: false; readonly error: 'forbidden' | 'reason_required' | 'last_line' } {
  const line = lines[index];
  if (!LINE_REMOVE_FROM.includes(status) || !line || line.removed)
    return { ok: false, error: 'forbidden' };
  const why = reason.trim().slice(0, 200);
  if (!why) return { ok: false, error: 'reason_required' };
  if (liveLines(lines).length === 1) return { ok: false, error: 'last_line' };
  const next = lines.map((l, i) => (i === index ? { ...l, removed: why } : l));
  return {
    ok: true,
    lines: next,
    total: orderTotal(next),
    giveBack: holdsStock(line.mode, status) ? [line] : [],
  };
}

export type BuildOrderResult =
  | { readonly ok: true; readonly lines: readonly OrderLine[]; readonly total: Micros }
  | {
      readonly ok: false;
      /** Нечего заказывать: корзина пуста или все позиции без цены и удалены. */
      readonly empty: boolean;
      /** Позиции, которых меньше, чем просят: остаток мог уйти, пока человек выбирал. */
      readonly shortage: readonly { offer: number; available: number }[];
      /** Сумма не помещается в точные целые: такой заказ не принимается. */
      readonly tooLarge?: boolean;
    };

export const MAX_QUANTITY = 1000;
export const MAX_CART_LINES = 100;

/** Склеивает повторы одной позиции и выбрасывает мусор из присланного браузером. */
export function cleanCart(
  lines: ReadonlyArray<Partial<Record<keyof CartLine, unknown>>>,
): CartLine[] {
  const byOffer = new Map<number, number>();
  for (const line of lines) {
    const offer = Number(line.offer);
    const quantity = Math.floor(Number(line.quantity));
    if (!Number.isInteger(offer) || offer <= 0 || !Number.isFinite(quantity) || quantity < 1)
      continue;
    byOffer.set(offer, Math.min((byOffer.get(offer) ?? 0) + quantity, MAX_QUANTITY));
  }
  return [...byOffer].slice(0, MAX_CART_LINES).map(([offer, quantity]) => ({ offer, quantity }));
}

/** Что корзина поменяла, сверив количество с остатком. */
export interface StockFit {
  /** Строки, которые идут в заказ: количество не больше остатка, проданных нет. */
  readonly lines: readonly CartLine[];
  /** Урезанные строки: сколько было и сколько осталось. */
  readonly trimmed: readonly {
    readonly offer: number;
    readonly from: number;
    readonly to: number;
  }[];
  /** Позиции с нулевым остатком: остаются в корзине с пометкой, в заказ не идут. */
  readonly soldOut: readonly number[];
}

/**
 * Корзина по остатку: то же правило, что у `buildOrder`, но до «Оформить».
 *
 * @remarks
 * Сервер отклоняет заказ целиком при нехватке. Корзина сверяет раньше: урезает
 * количество до остатка, а проданную позицию оставляет на виду с пометкой -
 * покупатель видит, что пропало, а не находит корзину короче без объяснений.
 * Позиция без остатка в данных (`stock` пусто) не ограничена; незнакомая
 * позиция пропускается как есть - её судьбу решает сверка цен.
 */
export function fitCartToStock(
  cart: ReadonlyArray<CartLine>,
  offers: ReadonlyArray<{ readonly id: number; readonly stock: number | null }>,
): StockFit {
  const stock = new Map(offers.map((o) => [o.id, o.stock]));
  const lines: CartLine[] = [];
  const trimmed: { offer: number; from: number; to: number }[] = [];
  const soldOut: number[] = [];
  for (const line of cart) {
    const left = stock.get(line.offer);
    if (left === undefined || left === null || line.quantity <= left) {
      lines.push(line);
    } else if (left <= 0) {
      soldOut.push(line.offer);
    } else {
      trimmed.push({ offer: line.offer, from: line.quantity, to: left });
      lines.push({ offer: line.offer, quantity: left });
    }
  }
  return { lines, trimmed, soldOut };
}

/**
 * Заказ из корзины и позиций из базы (И-1, И-2).
 *
 * @remarks
 * Цена берётся из позиции, а не из корзины: подменить её в запросе нельзя.
 * Удалённая позиция и позиция без цены молча выпадают - их и в корзине уже
 * нельзя было купить. Нехватка остатка отклоняет заказ целиком: урезанный
 * заказ покупатель не просил.
 */
export function buildOrder(
  cart: ReadonlyArray<CartLine>,
  offers: ReadonlyArray<OfferSnapshot>,
): BuildOrderResult {
  const byId = new Map(offers.map((o) => [o.id, o]));
  const lines: OrderLine[] = [];
  const shortage: { offer: number; available: number }[] = [];
  for (const { offer, quantity } of cleanCart(cart)) {
    const o = byId.get(offer);
    if (!o || o.price === null || o.price <= 0) continue;
    if (o.stock !== null && quantity > o.stock) {
      shortage.push({ offer, available: Math.max(o.stock, 0) });
      continue;
    }
    lines.push({
      offer,
      title: o.title,
      quantity,
      price: o.price,
      sum: o.price * quantity,
      mode: o.howToBuy,
      deposit: o.deposit !== null && o.deposit > 0 && o.deposit < o.price ? o.deposit : null,
      ...(o.listPrice ? { listPrice: o.listPrice } : {}),
    });
  }
  if (shortage.length > 0 || lines.length === 0) {
    return { ok: false, empty: lines.length === 0 && shortage.length === 0, shortage };
  }
  const total = lines.reduce((t, l) => t + l.sum, 0);
  // Сумма строки и итог - целые микроединицы; за пределом точных целых счёт врёт.
  if (!Number.isSafeInteger(total) || lines.some((l) => !Number.isSafeInteger(l.sum))) {
    return { ok: false, empty: false, shortage: [], tooLarge: true };
  }
  return { ok: true, lines, total };
}

/** Строки счёта на бронь: по строке на каждую позицию заказа с бронью. */
export function depositLines(
  lines: readonly OrderLine[],
): { offer: null; title: string; quantity: number; price: Micros }[] {
  return lines
    .filter((l) => l.deposit !== null)
    .map((l) => ({
      offer: null,
      title: `Бронь: ${l.title}`,
      quantity: l.quantity,
      price: l.deposit!,
    }));
}

/** Цена позиции в основном счёте: после взятой брони - цена минус бронь. */
export function paymentPrice(line: OrderLine, depositTaken: boolean): Micros {
  return depositTaken && line.deposit !== null ? line.price - line.deposit : line.price;
}

/* ───────────────────────── Добавленные строки счёта ───────────────────────── */

/**
 * Вид добавленной строки счёта: своя строка с ценой (доставка, упаковка), позиция
 * каталога по цене каталога, скидка.
 */
export type ExtraKind = 'charge' | 'offer' | 'discount';
export const EXTRA_KINDS: readonly ExtraKind[] = ['charge', 'offer', 'discount'];

export interface ExtraLineInput {
  readonly kind: ExtraKind;
  readonly title: string;
  /** Позиция каталога - у вида «позиция». */
  readonly offer: number | null;
  readonly quantity: number;
  /** Цена своей строки; у скидки - её размер; у позиции каталога берётся из каталога. */
  readonly price: Micros;
  /** У скидки - позиция заказа, на чью строку она; пусто - на заказ целиком. */
  readonly appliesTo: number | null;
}

export interface ExtraLine extends ExtraLineInput {
  /** Сколько строка добавляет к итогу; у скидки отрицательная. */
  readonly sum: Micros;
}

/** Строка счёта, на которую ложится скидка: строки из заказа. */
export interface DiscountBase {
  readonly offer: number | null;
  readonly sum: Micros;
}

export const MAX_EXTRA_LINES = 50;

/**
 * Раскладывает скидку на заказ по строкам пропорционально их сумме.
 *
 * @remarks
 * Без раскладки при снятии строки или частичном возврате нельзя сказать, какая
 * часть скидки уходит вместе со строкой. Доли - целые микроединицы, остаток от
 * округления достаётся строкам с наибольшей дробной частью; сумма долей равна скидке.
 */
export function spreadDiscount(sums: readonly Micros[], amount: Micros): Micros[] {
  const base = sums.reduce((t, x) => t + x, 0);
  if (base <= 0 || amount <= 0) return sums.map(() => 0);
  const exact = sums.map((x) => (x * amount) / base);
  const shares = exact.map(Math.floor);
  let rest = amount - shares.reduce((t, x) => t + x, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (rest <= 0) break;
    shares[i]! += 1;
    rest -= 1;
  }
  return shares;
}

/**
 * Добавленные строки счёта, проверенные против строк из заказа и каталога.
 *
 * @remarks
 * Позиция каталога идёт по цене каталога: цену из формы не берём. Скидка на строку
 * не больше её суммы, скидка на заказ - не больше того, что осталось от строк из
 * заказа после скидок на строки. Доставка и свои строки под скидку не попадают.
 *
 * `shares` - доля скидки на каждую строку из заказа: её скидки на строку плюс часть
 * скидки на заказ, разложенной по остаткам строк (`spreadDiscount`). Доля хранится
 * у строки счёта: при частичном возврате известно, какая часть скидки уходит с ней
 * (ADR-007).
 */
export function extraLines(
  base: readonly DiscountBase[],
  input: readonly ExtraLineInput[],
  catalog: (offer: number) => { readonly title: string; readonly price: Micros } | null,
):
  | {
      readonly ok: true;
      readonly lines: ExtraLine[];
      readonly sum: Micros;
      readonly shares: Micros[];
    }
  | { readonly ok: false; readonly error: 'invalid' | 'discount_too_large' } {
  if (input.length > MAX_EXTRA_LINES) return { ok: false, error: 'invalid' };
  const lines: ExtraLine[] = [];
  const lineDiscount = new Map<number, Micros>();
  let orderDiscount = 0;
  for (const l of input) {
    const quantity = l.kind === 'discount' ? 1 : Math.floor(Number(l.quantity));
    if (!EXTRA_KINDS.includes(l.kind) || !Number.isInteger(quantity) || quantity < 1)
      return { ok: false, error: 'invalid' };
    if (l.kind === 'offer') {
      const o = l.offer === null ? null : catalog(l.offer);
      if (!o || o.price <= 0) return { ok: false, error: 'invalid' };
      lines.push({
        ...l,
        title: o.title,
        quantity,
        price: o.price,
        appliesTo: null,
        sum: o.price * quantity,
      });
      continue;
    }
    const price = Math.round(Number(l.price));
    const title = String(l.title ?? '')
      .trim()
      .slice(0, 200);
    if (!Number.isSafeInteger(price) || price <= 0 || !title)
      return { ok: false, error: 'invalid' };
    if (l.kind === 'charge') {
      lines.push({
        ...l,
        title,
        offer: null,
        quantity,
        price,
        appliesTo: null,
        sum: price * quantity,
      });
      continue;
    }
    if (l.appliesTo !== null) {
      if (!base.some((b) => b.offer === l.appliesTo)) return { ok: false, error: 'invalid' };
      lineDiscount.set(l.appliesTo, (lineDiscount.get(l.appliesTo) ?? 0) + price);
    } else orderDiscount += price;
    lines.push({ ...l, title, offer: null, quantity: 1, price, sum: -price });
  }
  for (const [offer, d] of lineDiscount) {
    const lineSum = base.filter((b) => b.offer === offer).reduce((t, b) => t + b.sum, 0);
    if (d > lineSum) return { ok: false, error: 'discount_too_large' };
  }
  const left =
    base.reduce((t, b) => t + b.sum, 0) - [...lineDiscount.values()].reduce((t, d) => t + d, 0);
  if (orderDiscount > left) return { ok: false, error: 'discount_too_large' };
  const sum = lines.reduce((t, l) => t + l.sum, 0);
  if (!Number.isSafeInteger(sum)) return { ok: false, error: 'invalid' };
  // Скидка на строку делится между строками той же позиции по их сумме; остаток после
  // скидок на строки - основа для раскладки скидки на заказ.
  const own = base.map(() => 0);
  for (const [offer, d] of lineDiscount) {
    const idx = base.flatMap((b, i) => (b.offer === offer ? [i] : []));
    spreadDiscount(
      idx.map((i) => base[i]!.sum),
      d,
    ).forEach((share, k) => (own[idx[k]!]! += share));
  }
  const spread = spreadDiscount(
    base.map((b, i) => b.sum - own[i]!),
    orderDiscount,
  );
  return { ok: true, lines, sum, shares: own.map((x, i) => x + spread[i]!) };
}

/* ───────────────────────── Настройки магазина ───────────────────────── */

/** Спрашивать ли поле анкеты: обязательно, по желанию или не спрашивать. */
export type AskField = 'required' | 'optional' | 'hidden';

export interface CheckoutRules {
  readonly phone: AskField;
  readonly email: AskField;
  readonly comment: boolean;
  /** Как проверять телефон - формат страны из `PHONE_FORMATS`. */
  readonly phoneFormat: PhoneFormatKey;
}

export const DEFAULT_CHECKOUT: CheckoutRules = {
  phone: 'optional',
  email: 'optional',
  comment: true,
  phoneFormat: DEFAULT_PHONE_FORMAT,
};

export interface ShopSettings {
  readonly payee: {
    readonly name: string;
    readonly inn: string;
    readonly account: string;
    readonly bank: string;
    readonly bik: string;
    readonly corrAccount: string;
  };
  readonly sbp: { readonly phone: string; readonly bank: string; readonly recipient: string };
  readonly card: string;
  readonly cardRecipient: string;
  /** Сколько часов непринятый заказ ждёт менеджера, потом отменяется. */
  readonly orderHoldHours: number;
  /** Срок оплаты нового счёта по умолчанию, в днях; 0 - без срока. */
  readonly invoiceDueDays: number;
  readonly checkout: CheckoutRules;
  /** Адрес страницы, где стоит корзина: на него ведут шапка и витрина. */
  readonly cartHref: string;
  /** Подпись пункта меню, ведущего в каталог `/shop`. */
  readonly menuTitle: string;
}

/** Настройки магазина как они лежат в CMS: любое поле может быть пустым. */
export type ShopSettingsInput = {
  readonly [K in keyof ShopSettings]?: unknown;
};

export const DEFAULT_INVOICE_DUE_DAYS = 3;
export const DEFAULT_CART_HREF = '/cart';
export const DEFAULT_SHOP_MENU_TITLE = 'Магазин';
/** Адрес каталога: индекс разделов магазина. */
export const CATALOG_HREF = '/shop';

const text = (v: unknown, max = 200): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';
const whole = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : fallback;
const ask = (v: unknown, fallback: AskField): AskField =>
  v === 'required' || v === 'optional' || v === 'hidden' ? v : fallback;

/**
 * Настройки магазина с умолчаниями: пустое и негодное поле - значение по умолчанию.
 *
 * @remarks
 * Одна точка разбора для сценариев и сайта: срок брони заказа, срок счёта и
 * анкета читаются одинаково везде. Спрятать оба способа связи нельзя -
 * менеджеру будет некуда позвонить, - тогда телефон спрашивается по желанию.
 */
export function shopSettings(raw: ShopSettingsInput | null | undefined): ShopSettings {
  const r = (raw ?? {}) as Record<string, unknown>;
  const payee = (r['payee'] ?? {}) as Record<string, unknown>;
  const sbp = (r['sbp'] ?? {}) as Record<string, unknown>;
  const co = (r['checkout'] ?? {}) as Record<string, unknown>;
  let phone = ask(co['phone'], DEFAULT_CHECKOUT.phone);
  const email = ask(co['email'], DEFAULT_CHECKOUT.email);
  if (phone === 'hidden' && email === 'hidden') phone = 'optional';
  return {
    payee: {
      name: text(payee['name']),
      inn: text(payee['inn'], 12),
      account: text(payee['account'], 20),
      bank: text(payee['bank']),
      bik: text(payee['bik'], 9),
      corrAccount: text(payee['corrAccount'], 20),
    },
    sbp: {
      phone: text(sbp['phone'], 32),
      bank: text(sbp['bank']),
      recipient: text(sbp['recipient'], 80),
    },
    card: text(r['card'], 32),
    cardRecipient: text(r['cardRecipient'], 80),
    orderHoldHours: whole(r['orderHoldHours'], 1, 720, STALE_ORDER_HOURS),
    invoiceDueDays: whole(r['invoiceDueDays'], 0, 90, DEFAULT_INVOICE_DUE_DAYS),
    checkout: {
      phone,
      email,
      comment: co['comment'] !== false,
      phoneFormat: isPhoneFormat(co['phoneFormat']) ? co['phoneFormat'] : DEFAULT_PHONE_FORMAT,
    },
    cartHref: localPath(r['cartHref']) ?? DEFAULT_CART_HREF,
    menuTitle: text(r['menuTitle'], 40) || DEFAULT_SHOP_MENU_TITLE,
  };
}

/**
 * Путь своего сайта: с одной косой черты в начале; чужой адрес и мусор - null.
 *
 * @remarks
 * Обратную косую браузер читает как прямую: `/\evil.example` увёл бы на чужой домен.
 */
function localPath(v: unknown): string | null {
  const path = text(v);
  return /^\/(?![/\\])[^\s\\]*$/.test(path) ? path : null;
}

/* ───────────────────────── Анкета покупателя ───────────────────────── */

export interface BuyerInput {
  readonly name: string;
  readonly phone: string;
  readonly email: string;
  readonly comment: string;
}

export const BUYER_LIMITS = { name: 100, phone: 32, email: 254, comment: 1000 } as const;

export type BuyerErrors = Partial<Record<keyof BuyerInput | 'contact' | 'consent', string>>;

/**
 * Проверка анкеты: одна для формы на сайте и для сервера.
 *
 * @remarks
 * Ошибки - по полям, чтобы форма показала их рядом с полем. Что спрашивать,
 * решает владелец (`CheckoutRules`): обязательное поле не пустое, скрытое не
 * принимается вовсе. Когда ни одно поле связи не обязательно, нужно хотя бы
 * одно из спрошенных. Согласие на обработку данных обязательно
 * (152-ФЗ). Текст обрезается по краям и больше никак не меняется: экранирует
 * его тот, кто выводит, а не тот, кто принимает.
 */
export function checkBuyer(
  raw: Record<string, unknown>,
  rules: CheckoutRules = DEFAULT_CHECKOUT,
): { ok: true; buyer: BuyerInput } | { ok: false; errors: BuyerErrors } {
  const read = (k: keyof BuyerInput): string =>
    typeof raw[k] === 'string' ? (raw[k] as string).trim() : '';
  const buyer: BuyerInput = {
    name: read('name'),
    phone: rules.phone === 'hidden' ? '' : read('phone'),
    email: rules.email === 'hidden' ? '' : read('email'),
    comment: rules.comment ? read('comment') : '',
  };
  const errors: BuyerErrors = {};
  if (!buyer.name) errors.name = 'Как к вам обращаться';
  for (const k of Object.keys(BUYER_LIMITS) as (keyof BuyerInput)[]) {
    if (buyer[k].length > BUYER_LIMITS[k]) errors[k] = `Не длиннее ${BUYER_LIMITS[k]} знаков`;
  }
  if (rules.phone === 'required' && !buyer.phone) errors.phone = 'Нужен телефон';
  if (rules.email === 'required' && !buyer.email) errors.email = 'Нужна почта';
  const anyRequired = rules.phone === 'required' || rules.email === 'required';
  if (!anyRequired && !buyer.phone && !buyer.email) {
    errors.contact =
      rules.phone === 'hidden'
        ? 'Почта - чтобы с вами связаться'
        : rules.email === 'hidden'
          ? 'Телефон - чтобы с вами связаться'
          : 'Телефон или почта - чтобы с вами связаться';
  }
  // Формат телефона выбирает владелец: шаблоном пользуются сайты разных стран.
  if (buyer.phone && !checkPhone(buyer.phone, rules.phoneFormat))
    errors.phone = `Номер целиком, например ${PHONE_FORMATS[rules.phoneFormat].example}`;
  if (buyer.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyer.email))
    errors.email = 'Почта в виде name@example.ru';
  if (raw['consent'] !== true) errors.consent = 'Нужно согласие на обработку данных';
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, buyer };
}

/* ───────────────────────── Что видит сайт ───────────────────────── */

/**
 * Позиция витрины глазами сайта (`/api/shop/offers`).
 *
 * @remarks
 * Цена - `Money` в валюте магазина; пусто - «цена по запросу», в корзину не
 * кладётся. Сырые микроединицы из базы наружу не выходят.
 */
export interface OfferView {
  readonly id: number;
  readonly title: string;
  readonly price: Money | null;
  /** Цена по прайсу, пока идёт акция: показывается зачёркнутой рядом с ценой. */
  readonly listPrice?: Money | null;
  /** Артикул продавца; пусто - строки артикула на карточке нет. */
  readonly sku?: string | null;
  readonly stock: number | null;
  readonly summary: string | null;
  readonly image: unknown;
  /** Дополнительные фото позиции для предпросмотра на карточке (hover-scrub / свайп). */
  readonly gallery?: readonly unknown[] | undefined;
  readonly howToBuy: HowToBuy;
  /** Бронь за единицу; пусто - позиция без брони. */
  readonly deposit: Money | null;
  /** Адрес позиции `/shop/item/<слаг>`; пусто - своей страницы нет. */
  readonly slug: string | null;
  /** Слаг раздела каталога; пусто - позиция вне разделов. */
  readonly section: string | null;
  /** Значения характеристик раздела по их ключам. */
  readonly specs: Readonly<Record<string, SpecValue>>;
}

/**
 * Позиция глазами каталога: значения характеристик раздела плюс общие для
 * магазина - наличие, скидка и цена (`SHOP_CHARACTERISTICS`).
 *
 * @remarks
 * Цена числом в единицах валюты: диапазон в фильтре вводят рублями, а не
 * микроединицами. Позиция без цены в фильтр цены не попадает.
 */
export function catalogItemOf<T extends OfferView>(offer: T): T & CatalogItem {
  return {
    ...offer,
    specs: {
      ...offer.specs,
      'in-stock': offer.stock === null || offer.stock > 0,
      sale: Boolean(offer.price && offer.listPrice),
      price: offer.price ? offer.price.units + offer.price.micros / 1_000_000 : null,
    },
  };
}

/**
 * Скидка акции в процентах для пометки «−15%» у цены.
 *
 * @returns целый процент от цены по прайсу; `null` без акции, при разных валютах
 * и когда выгода меньше процента - пометка «−0%» покупателю ничего не говорит.
 */
export function discountPercent(
  price: Money | null | undefined,
  listPrice: Money | null | undefined,
): number | null {
  if (!price || !listPrice || price.currency !== listPrice.currency) return null;
  const list = fromMoney(listPrice);
  const now = fromMoney(price);
  if (list <= 0 || now >= list) return null;
  const percent = Math.round(((list - now) / list) * 100);
  return percent >= 1 ? percent : null;
}

/** Страница позиции: всё из витрины плюс галерея, описание и характеристики раздела. */
export interface OfferDetailView extends OfferView {
  /** Картинки галереи как их отдаёт хранилище; первая - та же, что на витрине. */
  readonly gallery: readonly unknown[];
  /** Описание - текст редактора CMS. */
  readonly description: unknown;
  readonly sectionTitle: string | null;
  /** Характеристики раздела по порядку - для таблицы в карточке. */
  readonly characteristics: readonly Characteristic[];
  /** Похожие позиции раздела; пусто - ряда нет. */
  readonly similar: readonly OfferView[];
  /** Позиции, которые берут вместе с этой; пусто - ряда нет. */
  readonly together: readonly OfferView[];
}

/**
 * Карточка позиции без полей страницы: так её запоминает корзина.
 *
 * @remarks
 * Страница позиции отдаёт галерею, описание и характеристики раздела; в снимок
 * корзины и в данные клиентского компонента они не идут.
 */
export const offerViewOf = (o: OfferView): OfferView => ({
  id: o.id,
  title: o.title,
  price: o.price,
  listPrice: o.listPrice ?? null,
  sku: o.sku ?? null,
  stock: o.stock,
  summary: o.summary,
  image: o.image,
  howToBuy: o.howToBuy,
  deposit: o.deposit,
  slug: o.slug,
  section: o.section,
  specs: o.specs,
});

/** Раздел на странице каталога `/shop`: куда вести и сколько там позиций. */
export interface CatalogSectionSummary {
  readonly slug: string;
  readonly title: string;
  readonly description: string | null;
  readonly count: number;
  /** Картинка плитки раздела; пусто - плитка без картинки. */
  readonly image?: unknown;
}

/** Раздел каталога: название, описание и набор характеристик для фильтра. */
export interface CatalogSectionView {
  readonly slug: string;
  readonly title: string;
  readonly description: string | null;
  readonly characteristics: readonly Characteristic[];
  /** Слаг родительского раздела; пусто - верхний раздел. */
  readonly parent?: string | null;
  readonly image?: unknown;
}

/** Раздел на `/shop` без условий: несколько позиций и сколько их всего. */
export interface CatalogPreview {
  readonly section: CatalogSectionSummary;
  /** Начало раздела в его порядке. */
  readonly items: readonly OfferView[];
  /**
   * Последние позиции раздела, если их нет в начале.
   *
   * @remarks
   * Лента идёт по кругу: перед первой карточкой стоят последние, и при обратном
   * ходе они видны сразу. Середина догружается страницами выдачи (`laneNextPage`).
   */
  readonly tail?: readonly OfferView[];
}

/** Сколько позиций с начала раздела приходит в превью ленты. */
export const LANE_HEAD = 12;
/** Сколько позиций с конца раздела приходит в превью ленты. */
export const LANE_TAIL = 4;

/**
 * Кольцо ленты: начало, догруженные страницы и хвост раздела без повторов.
 *
 * @remarks
 * Страницы выдачи начинаются с первой позиции раздела и перекрывают начало,
 * а последняя страница - хвост. Позиция остаётся там, где встретилась первой,
 * кроме хвоста: он всегда замыкает кольцо.
 */
export function laneRing<T extends { readonly id: number }>(
  head: readonly T[],
  pages: readonly (readonly T[])[],
  tail: readonly T[],
): T[] {
  const last = new Set(tail.map((i) => i.id));
  const seen = new Set<number>();
  const ring: T[] = [];
  for (const item of [...head, ...pages.flat()]) {
    if (seen.has(item.id) || last.has(item.id)) continue;
    seen.add(item.id);
    ring.push(item);
  }
  return [...ring, ...tail];
}

/**
 * Какую страницу выдачи догрузить ленте, или null - кольцо собрано.
 *
 * @remarks
 * Страница размером `pageSize` покрывает позиции с `(n-1)*pageSize`. Нужны
 * страницы до той, на которой начинается хвост: дальше всё уже пришло.
 */
export function laneNextPage(
  count: number,
  headSize: number,
  tailSize: number,
  loadedPages: number,
  pageSize: number,
): number | null {
  const middleEnd = count - tailSize;
  if (middleEnd <= headSize) return null;
  const need = Math.ceil(middleEnd / pageSize);
  return loadedPages < need ? loadedPages + 1 : null;
}

/**
 * Выдача каталога страницей (`/api/shop/catalog`, docs/whg/44-catalog-search.md).
 *
 * @remarks
 * Сайт получает одну страницу, а не раздел целиком: вес ответа не зависит от
 * числа позиций. Фасеты и характеристики - для фильтра над выдачей; превью
 * разделов приходят только на `/shop` без запроса и условий.
 */
export interface CatalogResultView {
  /** Раздел выдачи; null - весь магазин. */
  readonly section: CatalogSectionView | null;
  /** Характеристики фильтра: общие для магазина, затем раздела. */
  readonly characteristics: readonly Characteristic[];
  readonly facets: readonly Facet[];
  readonly items: readonly OfferView[];
  readonly page: number;
  readonly pages: number;
  readonly total: number;
  readonly sort: SortKey;
  readonly previews: readonly CatalogPreview[];
  /** Дерево разделов со счётом - для панели «Каталог». */
  readonly tree: readonly SectionNode[];
  /** Путь до раздела выдачи - для крошек; на /shop пусто. */
  readonly path: readonly { readonly slug: string; readonly title: string }[];
  /** Подразделы раздела выдачи - плитками сверху; на /shop пусто. */
  readonly children: readonly SectionNode[];
}

export interface BuyerLineView {
  readonly title: string;
  readonly quantity: number;
  readonly price: Money;
  readonly sum: Money;
  /** Строку снял менеджер - причина; покупатель видит строку зачёркнутой. */
  readonly removed?: string | null;
  /** Скидка: покупатель видит её вычетом, сумма в строке - размер скидки. */
  readonly discount?: boolean;
}

export interface BuyerInvoiceView {
  readonly id: string;
  readonly kind: InvoiceKind;
  readonly purpose: InvoicePurpose;
  readonly status: InvoiceStatus;
  readonly overdue: boolean;
  readonly dueAt: string | null;
  readonly total: Money;
  /** Строки из заказа, затем добавленные: доставка, позиция, скидка. */
  readonly lines: readonly BuyerLineView[];
  /** Почему аннулирован; у живого счёта null. */
  readonly voidReason: string | null;
}

/** Заказ глазами покупателя (И-8): только эти поля, ничего служебного. */
export interface BuyerOrderView {
  readonly id: string;
  readonly status: OrderStatus;
  readonly createdAt: string;
  readonly total: Money;
  readonly lines: readonly (BuyerLineView & {
    readonly offer: number;
    /** Заявка: позицию подтвердит менеджер, остаток за покупателем ещё не закреплён. */
    readonly mode: HowToBuy;
    /** Бронь за единицу: часть цены, которую платят вперёд; без брони null. */
    readonly deposit: Money | null;
  })[];
  readonly buyer: BuyerInput;
  readonly invoices: readonly BuyerInvoiceView[];
  /** Почему заказ отменён - покупатель видит её по своей ссылке; у неотменённого null. */
  readonly cancelReason: string | null;
}

/**
 * «С этим часто берут»: позиции из тех же заказов, по числу совместных покупок.
 *
 * @param baskets - позиции заказов, в которых была эта позиция.
 */
export function boughtTogether(
  baskets: readonly (readonly number[])[],
  offer: number,
  limit: number,
): number[] {
  const counts = new Map<number, number>();
  for (const basket of baskets) {
    if (!basket.includes(offer)) continue;
    for (const other of new Set(basket)) {
      if (other !== offer) counts.set(other, (counts.get(other) ?? 0) + 1);
    }
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, limit)
    .map(([id]) => id);
}

/** Сколько заказов на странице «Моих заказов»: столько сайт спрашивает, столько сервер отдаёт. */
export const MY_ORDERS_PAGE = 10;

/** Заказ строкой списка «Мои заказы»; строки, анкета и счета - только на странице заказа по ссылке. */
export interface BuyerOrderSummary {
  readonly id: string;
  readonly status: OrderStatus;
  readonly createdAt: string;
  readonly total: Money;
}

export const ORDER_STATUS_LABELS: Readonly<Record<OrderStatus, string>> = {
  new: 'Новый',
  accepted: 'Принят',
  done: 'Выполнен',
  cancelled: 'Отменён',
};

export const INVOICE_STATUS_LABELS: Readonly<Record<InvoiceStatus, string>> = {
  draft: 'Черновик',
  issued: 'Ждёт оплаты',
  reported: 'Оплата проверяется',
  paid: 'Оплачен',
  voided: 'Аннулирован',
};

/** Подпись суммы счёта: у оплаченного - сколько заплачено, у остальных - сколько платить. */
export const INVOICE_TOTAL_LABELS: Readonly<Record<InvoiceStatus, string>> = {
  draft: 'К оплате',
  issued: 'К оплате',
  reported: 'К оплате',
  paid: 'Оплачено',
  voided: 'Сумма',
};

/** Где заказ с точки зрения покупателя: от этого зависит, что ему делать дальше. */
export type BuyerStep =
  | 'placed'
  | 'awaiting-invoice'
  | 'awaiting-payment'
  | 'payment-reported'
  | 'deposit-paid'
  | 'paid'
  | 'done'
  | 'cancelled';

export const BUYER_STEP_TEXT: Readonly<Record<BuyerStep, string>> = {
  placed: 'Заказ получен. Продавец свяжется с вами, подтвердит наличие и выставит счёт.',
  'awaiting-invoice':
    'Заказ подтверждён. Счёт появится на этой странице, как только продавец его выставит.',
  'awaiting-payment': 'Заказ подтверждён. Оплатите счёт ниже и нажмите «Я оплатил».',
  'payment-reported': 'Оплата отмечена. Продавец проверит поступление денег.',
  'deposit-paid': 'Бронь оплачена. Счёт на остаток появится на этой странице.',
  paid: 'Счёт оплачен. Продавец свяжется с вами, чтобы передать заказ.',
  done: 'Заказ выполнен.',
  cancelled: 'Заказ отменён.',
};

/**
 * Шаг покупателя по заказу и его счетам.
 *
 * @remarks
 * У принятого заказа решает самый срочный счёт на оплату: неоплаченный важнее
 * того, что ждёт проверки, а тот - оплаченного. Возвраты, черновики и
 * аннулированные на шаг не влияют. Оплаченная бронь без оплаченного основного
 * счёта - отдельный шаг: покупатель ещё должен остаток.
 */
export function buyerStep(
  order: OrderStatus,
  invoices: readonly {
    readonly kind: InvoiceKind;
    readonly purpose: InvoicePurpose;
    readonly status: InvoiceStatus;
  }[],
): BuyerStep {
  if (order === 'new') return 'placed';
  if (order === 'done') return 'done';
  if (order === 'cancelled') return 'cancelled';
  const own = invoices.filter((i) => i.kind === 'invoice');
  const has = (status: InvoiceStatus, purpose?: InvoicePurpose) =>
    own.some((i) => i.status === status && (purpose === undefined || i.purpose === purpose));
  if (has('issued')) return 'awaiting-payment';
  if (has('reported')) return 'payment-reported';
  if (has('paid', 'payment')) return 'paid';
  if (has('paid', 'deposit')) return 'deposit-paid';
  return 'awaiting-invoice';
}
