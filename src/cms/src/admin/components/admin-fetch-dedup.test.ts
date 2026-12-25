import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchJsonDedup, invalidateFetchDedup } from './admin-fetch-dedup';

describe('admin-fetch-dedup', () => {
  beforeEach(() => {
    invalidateFetchDedup();
  });

  it('схлопывает одновременные GET-запросы по одному URL в один вызов', async () => {
    const fetcher = vi.fn(async () => ({ id: 5, ok: true }));
    const [a, b, c] = await Promise.all([
      fetchJsonDedup('/api/shop/admin/orders/5', fetcher, 500),
      fetchJsonDedup('/api/shop/admin/orders/5', fetcher, 500),
      fetchJsonDedup('/api/shop/admin/orders/5', fetcher, 500),
    ]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(a).toEqual({ id: 5, ok: true });
    expect(b).toBe(a);
    expect(c).toBe(a);
  });

  it('не смешивает разные URL и уважает invalidateFetchDedup', async () => {
    const f1 = vi.fn(async () => ({ id: 1 }));
    const f2 = vi.fn(async () => ({ id: 2 }));
    await Promise.all([
      fetchJsonDedup('/api/shop/admin/orders/1', f1, 500),
      fetchJsonDedup('/api/shop/admin/orders/2', f2, 500),
    ]);
    expect(f1).toHaveBeenCalledTimes(1);
    expect(f2).toHaveBeenCalledTimes(1);

    invalidateFetchDedup('/api/shop/admin/orders/1');
    await fetchJsonDedup('/api/shop/admin/orders/1', f1, 500);
    expect(f1).toHaveBeenCalledTimes(2);
    expect(f2).toHaveBeenCalledTimes(1);
  });

  it('не кэширует упавший запрос и разрешает повторный вызов', async () => {
    const failing = vi.fn(async () => {
      throw new Error('network');
    });
    const ok = vi.fn(async () => ({ ok: true }));
    expect(await fetchJsonDedup('/api/x', failing, 500)).toBeNull();
    expect(await fetchJsonDedup('/api/x', ok, 500)).toEqual({ ok: true });
    expect(ok).toHaveBeenCalledTimes(1);
  });
});
