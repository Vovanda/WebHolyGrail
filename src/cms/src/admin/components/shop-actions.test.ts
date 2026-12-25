import { describe, expect, it } from 'vitest';

import {
  buildInvoiceActionItems,
  buildOrderActionItems,
  type InvoiceActionStateInput,
  type OrderActionStateInput,
} from './shop-actions';

describe('buildOrderActionItems', () => {
  it.each<{
    name: string;
    input: OrderActionStateInput;
    expected: [string, string, boolean][];
  }>([
    {
      name: 'новый заказ: Принять (primary, save) + Отменить (danger)',
      input: { actions: ['cancel', 'accept'] },
      expected: [
        ['accept', 'primary', true],
        ['cancel', 'danger', false],
      ],
    },
    {
      name: 'принятый заказ с бронёй: Бронь (primary), Основной счёт (secondary), Отменить (danger)',
      input: { actions: ['cancel'], canDeposit: true, canInvoice: true },
      expected: [
        ['deposit', 'primary', true],
        ['invoice', 'secondary', true],
        ['cancel', 'danger', false],
      ],
    },
    {
      name: 'принятый заказ с оплаченным счётом: Выполнен (primary) + Отменить (danger)',
      input: { actions: ['cancel', 'complete'] },
      expected: [
        ['complete', 'primary', true],
        ['cancel', 'danger', false],
      ],
    },
    {
      name: 'выполненный заказ: пусто',
      input: { actions: [] },
      expected: [],
    },
  ])('$name', ({ input, expected }) => {
    const items = buildOrderActionItems(input);
    expect(items.map((i) => [i.action, i.tone, i.requiresSave])).toEqual(expected);
  });
});

describe('buildInvoiceActionItems', () => {
  it.each<{
    name: string;
    input: InvoiceActionStateInput;
    expected: [string, string, boolean][];
  }>([
    {
      name: 'черновик счёта: Выставить (primary, save) + Удалить черновик (danger)',
      input: { actions: ['issue'], canDelete: true },
      expected: [
        ['issue', 'primary', true],
        ['delete', 'danger', false],
      ],
    },
    {
      name: 'выставленный счёт: Оплата получена (primary) + Аннулировать (danger)',
      input: { actions: ['void', 'confirm'] },
      expected: [
        ['confirm', 'primary', false],
        ['void', 'danger', false],
      ],
    },
    {
      name: 'оплата заявлена: Оплата получена (primary) + Денег нет (danger) + Аннулировать (danger)',
      input: { actions: ['void', 'reject', 'confirm'] },
      expected: [
        ['confirm', 'primary', false],
        ['reject', 'danger', false],
        ['void', 'danger', false],
      ],
    },
    {
      name: 'оплаченный счёт с доступным возвратом: Вернуть деньги (primary)',
      input: { actions: [], canRefund: true },
      expected: [['refund', 'primary', false]],
    },
  ])('$name', ({ input, expected }) => {
    const items = buildInvoiceActionItems(input);
    expect(items.map((i) => [i.action, i.tone, i.requiresSave])).toEqual(expected);
  });
});
