/**
 * Чистый in-memory fixed-window rate-limiter с ограничением памяти (ADR-009).
 *
 * @remarks
 * Используется для защиты `/internal/telemetry` и любых публичных route handlers.
 * Не зависит от `node:*`, принимает инжектируемый `now()` для детерминированных тестов.
 */

export interface WindowRateLimitRule {
  readonly limit: number;
  readonly windowMs: number;
  readonly maxKeys?: number;
}

export interface WindowRateLimitResult {
  readonly allowed: boolean;
  readonly remaining: number;
  readonly retryAfterSeconds: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

export interface WindowRateLimiter {
  take(key: string): WindowRateLimitResult;
  reset(): void;
  readonly size: number;
}

export function createWindowRateLimiter(
  rule: WindowRateLimitRule,
  now: () => number = () => Date.now(),
): WindowRateLimiter {
  const maxKeys = rule.maxKeys ?? 10_000;
  const buckets = new Map<string, Bucket>();

  function sweep(currentMs: number): void {
    if (buckets.size < maxKeys) return;
    for (const [key, bucket] of Array.from(buckets.entries())) {
      if (bucket.resetAt <= currentMs) {
        buckets.delete(key);
      }
    }
    while (buckets.size >= maxKeys) {
      const oldest = buckets.keys().next().value;
      if (oldest === undefined) break;
      buckets.delete(oldest);
    }
  }

  return {
    take(key: string): WindowRateLimitResult {
      const currentMs = now();
      const existing = buckets.get(key);
      if (!existing || existing.resetAt <= currentMs) {
        sweep(currentMs);
        const resetAt = currentMs + rule.windowMs;
        buckets.set(key, { count: 1, resetAt });
        return {
          allowed: true,
          remaining: Math.max(0, rule.limit - 1),
          retryAfterSeconds: Math.max(1, Math.ceil(rule.windowMs / 1000)),
        };
      }

      if (existing.count >= rule.limit) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - currentMs) / 1000)),
        };
      }

      existing.count += 1;
      return {
        allowed: true,
        remaining: Math.max(0, rule.limit - existing.count),
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - currentMs) / 1000)),
      };
    },
    reset(): void {
      buckets.clear();
    },
    get size(): number {
      return buckets.size;
    },
  };
}
