export type ShopActionTone = 'primary' | 'secondary' | 'danger';

export interface ShopActionItem {
  readonly action: string;
  readonly label: string;
  readonly tone: ShopActionTone;
  /** Перед переходом сохранить несохранённые правки формы (например, срок оплаты или строки счёта). */
  readonly requiresSave: boolean;
}

export const SHOP_ACTION_LABELS: Readonly<Record<string, string>> = {
  accept: 'Принять',
  complete: 'Выполнен',
  cancel: 'Отменить заказ',
  invoice: 'Выставить счёт',
  deposit: 'Счёт на бронь',
  issue: 'Выставить',
  confirm: 'Оплата получена',
  reject: 'Денег нет',
  void: 'Аннулировать',
  refund: 'Вернуть деньги',
  delete: 'Удалить черновик',
};

const DANGER_ACTIONS = new Set(['cancel', 'void', 'delete', 'reject']);
const SAVE_BEFORE_ACTIONS = new Set(['accept', 'deposit', 'invoice', 'complete', 'issue']);

const ORDER_PRIORITY = ['accept', 'deposit', 'invoice', 'complete', 'cancel'] as const;
const INVOICE_PRIORITY = ['issue', 'confirm', 'refund', 'reject', 'void', 'delete'] as const;

function buildItems(rawActions: readonly string[], priority: readonly string[]): ShopActionItem[] {
  const unique = new Set(rawActions);
  const ordered: string[] = [];

  for (const key of priority) {
    if (unique.has(key)) {
      ordered.push(key);
      unique.delete(key);
    }
  }
  for (const key of unique) ordered.push(key);

  let primaryAssigned = false;
  return ordered.map((action) => {
    const isDanger = DANGER_ACTIONS.has(action);
    let tone: ShopActionTone;
    if (isDanger) {
      tone = 'danger';
    } else if (!primaryAssigned) {
      tone = 'primary';
      primaryAssigned = true;
    } else {
      tone = 'secondary';
    }
    return {
      action,
      label: SHOP_ACTION_LABELS[action] ?? action,
      tone,
      requiresSave: SAVE_BEFORE_ACTIONS.has(action),
    };
  });
}

export interface OrderActionStateInput {
  readonly actions: readonly string[];
  readonly canDeposit?: boolean;
  readonly canInvoice?: boolean;
}

export function buildOrderActionItems(state: OrderActionStateInput): ShopActionItem[] {
  const raw = [
    ...state.actions,
    ...(state.canDeposit ? ['deposit'] : []),
    ...(state.canInvoice ? ['invoice'] : []),
  ];
  return buildItems(raw, ORDER_PRIORITY);
}

export interface InvoiceActionStateInput {
  readonly actions: readonly string[];
  readonly canRefund?: boolean;
  readonly canDelete?: boolean;
}

export function buildInvoiceActionItems(state: InvoiceActionStateInput): ShopActionItem[] {
  const raw = [
    ...state.actions,
    ...(state.canRefund ? ['refund'] : []),
    ...(state.canDelete ? ['delete'] : []),
  ];
  return buildItems(raw, INVOICE_PRIORITY);
}
