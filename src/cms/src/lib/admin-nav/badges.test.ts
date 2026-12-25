import { describe, expect, it, vi } from 'vitest';

import { formatNavBadgeCount, readAdminInboxCounts, sumGroupBadgeCounts } from './badges';

describe('admin-nav/badges', () => {
  it.each([
    [undefined, null],
    [0, null],
    [-3, null],
    [Number.NaN, null],
    [Number.POSITIVE_INFINITY, null],
    [1, '1'],
    [7, '7'],
    [99, '99'],
    [100, '99+'],
    [1540, '99+'],
  ])('formatNavBadgeCount(%s) -> %s', (input, expected) => {
    expect(formatNavBadgeCount(input)).toBe(expected);
  });

  it('sumGroupBadgeCounts суммирует только положительные счётчики группы', () => {
    expect(
      sumGroupBadgeCounts(['orders', 'invoices', 'offers'], {
        orders: 3,
        'form-submissions': 5,
      }),
    ).toBe(3);
    expect(
      sumGroupBadgeCounts(['orders', 'form-submissions'], { orders: 2, 'form-submissions': 4 }),
    ).toBe(6);
    expect(sumGroupBadgeCounts(['orders'], undefined)).toBe(0);
  });

  it('readAdminInboxCounts считает новые заказы и заявки параллельно', async () => {
    const count = vi.fn(async ({ collection }: { collection: string }) => ({
      totalDocs: collection === 'orders' ? 4 : 2,
    }));

    const res = await readAdminInboxCounts({
      payload: { count } as never,
      toggles: { 'module.shop': true },
      canReadOrders: true,
      canReadFormSubmissions: true,
    });

    expect(count).toHaveBeenCalledTimes(2);
    expect(res).toEqual({ orders: 4, 'form-submissions': 2 });
  });

  it('readAdminInboxCounts не опрашивает заказы при выключенном модуле shop и не падает при ошибке БД', async () => {
    const count = vi.fn(async () => {
      throw new Error('no such table');
    });

    const res = await readAdminInboxCounts({
      payload: { count } as never,
      toggles: { 'module.shop': false },
      canReadOrders: true,
      canReadFormSubmissions: true,
    });

    expect(count).toHaveBeenCalledTimes(1);
    expect(res).toEqual({});
  });

  it('readAdminInboxCounts скрывает нулевые счётчики', async () => {
    const count = vi.fn(async () => ({ totalDocs: 0 }));
    const res = await readAdminInboxCounts({
      payload: { count } as never,
      toggles: { 'module.shop': true },
      canReadOrders: true,
      canReadFormSubmissions: true,
    });
    expect(res).toEqual({});
  });
});
