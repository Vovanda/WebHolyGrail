import { describe, expect, it } from 'vitest';

import {
  computeBlockOrders,
  parseBlockDrawerView,
  parseBlockUsage,
  recordBlockUsage,
} from './block-drawer-mode';

describe('block-drawer-mode', () => {
  it.each([
    [null, 'list'],
    ['', 'list'],
    ['list', 'list'],
    ['grid', 'grid'],
    ['unknown', 'list'],
  ] as const)('parseBlockDrawerView(%j) -> %s', (raw, expected) => {
    expect(parseBlockDrawerView(raw)).toBe(expected);
  });

  it('parseBlockUsage фильтрует битый JSON и неположительные числа', () => {
    expect(parseBlockUsage('not-json')).toEqual({});
    expect(parseBlockUsage('{"Галерея": 3, "Цитата": 0, "Bad": -2, "Текст": 2.9}')).toEqual({
      Галерея: 3,
      Текст: 2,
    });
  });

  it('recordBlockUsage увеличивает счётчик и не мутирует исходный объект', () => {
    const base = { Галерея: 1 };
    const next = recordBlockUsage(base, 'Галерея');
    expect(next).toEqual({ Галерея: 2 });
    expect(base).toEqual({ Галерея: 1 });
  });

  it('computeBlockOrders поднимает часто используемые блоки вперёд с сохранением стабильности', () => {
    const labels = ['Герой', 'Цитата', 'Текст', 'Галерея'];
    const orders = computeBlockOrders(labels, { Текст: 5, Галерея: 2 });
    // Ожидаемый порядок показа: Текст (0), Галерея (1), Герой (2), Цитата (3)
    expect(orders).toEqual([2, 3, 0, 1]);
  });
});
