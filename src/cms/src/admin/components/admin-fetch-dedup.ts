/**
 * Короткая дедупликация одинаковых GET-запросов в админке: когда несколько
 * панелей на одной форме (например, `OrderSummaryPanel` и `OrderBuyerPreviewField`)
 * одновременно читают один и тот же ресурс, в сеть уходит один запрос.
 */

interface CacheEntry {
  readonly expiresAt: number;
  readonly promise: Promise<unknown>;
}

const inflight = new Map<string, CacheEntry>();

export function fetchJsonDedup<T>(
  url: string,
  fetcher: () => Promise<T | null>,
  ttlMs = 800,
): Promise<T | null> {
  const now = Date.now();
  const cached = inflight.get(url);
  if (cached && cached.expiresAt > now) {
    return cached.promise as Promise<T | null>;
  }

  const promise = fetcher().catch(() => {
    inflight.delete(url);
    return null;
  });

  inflight.set(url, { expiresAt: now + Math.max(0, ttlMs), promise });
  return promise;
}

export function invalidateFetchDedup(url?: string): void {
  if (url === undefined) {
    inflight.clear();
    return;
  }
  inflight.delete(url);
}
