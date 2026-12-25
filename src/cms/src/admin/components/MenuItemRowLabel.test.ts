import { describe, expect, it } from 'vitest';

import { formatMenuItemRowLabel, type MenuItemRowData } from './menu-item-row-label';

describe('formatMenuItemRowLabel', () => {
  it.each<{
    name: string;
    data: MenuItemRowData | null | undefined;
    rowNumber: number;
    expected: string;
  }>([
    {
      name: 'ручная ссылка с подписью и адресом',
      data: { kind: 'link', label: 'Возможности', href: '/#features' },
      rowNumber: 0,
      expected: 'Возможности — /#features',
    },
    {
      name: 'группа с подпунктами',
      data: { kind: 'link', label: 'Документы', children: [{}, {}, {}] },
      rowNumber: 1,
      expected: 'Документы (3)',
    },
    {
      name: 'только адрес без подписи',
      data: { href: '/about' },
      rowNumber: 2,
      expected: '/about',
    },
    {
      name: 'пустая строка использует номер',
      data: {},
      rowNumber: 4,
      expected: 'Пункт 05',
    },
    {
      name: 'undefined data использует номер',
      data: undefined,
      rowNumber: 0,
      expected: 'Пункт 01',
    },
    {
      name: 'динамический источник с подписью',
      data: { kind: 'dynamic', label: 'Каталог', sourceKey: 'shop:sections' },
      rowNumber: 0,
      expected: 'Каталог — Категории магазина',
    },
    {
      name: 'динамические страницы с префиксом',
      data: { kind: 'dynamic', sourceKey: 'pages:prefix', prefix: 'docs/' },
      rowNumber: 0,
      expected: 'Страницы: docs/',
    },
    {
      name: 'динамическая коллекция со slug',
      data: {
        kind: 'dynamic',
        label: 'Услуги',
        sourceKey: 'collection',
        collectionSlug: 'services',
      },
      rowNumber: 0,
      expected: 'Услуги — Коллекция: services',
    },
  ])('$name', ({ data, rowNumber, expected }) => {
    expect(formatMenuItemRowLabel(data, rowNumber)).toBe(expected);
  });
});
