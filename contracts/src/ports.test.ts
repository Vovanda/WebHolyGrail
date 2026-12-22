import { describe, expect, it } from 'vitest';

import { evaluateByteQuota, NOOP_ENTITLEMENT_PORT, NOOP_QUOTA_PORT } from './ports';

describe('contracts/ports', () => {
  it('NOOP_QUOTA_PORT и NOOP_ENTITLEMENT_PORT не накладывают ограничений', async () => {
    expect(await NOOP_QUOTA_PORT.checkMediaUpload(999_999_999)).toEqual({
      allowed: true,
      usedBytes: 0,
      limitBytes: null,
    });
    expect(await NOOP_QUOTA_PORT.getMediaUsage()).toEqual({ usedBytes: 0, limitBytes: null });
    expect(NOOP_ENTITLEMENT_PORT.hasModule('anything')).toBe(true);
    expect(NOOP_ENTITLEMENT_PORT.getLimit('forms')).toBeNull();
  });

  it.each([
    { name: 'без лимита (null)', used: 500, next: 1000, limit: null, allowed: true },
    { name: 'в пределах лимита', used: 500, next: 500, limit: 1000, allowed: true },
    { name: 'превышение на 1 байт', used: 500, next: 501, limit: 1000, allowed: false },
    {
      name: 'отрицательные значения обрезаются до 0',
      used: -10,
      next: -5,
      limit: 0,
      allowed: true,
    },
  ])('evaluateByteQuota: $name', ({ used, next, limit, allowed }) => {
    const result = evaluateByteQuota(used, next, limit);
    expect(result.allowed).toBe(allowed);
    if (!allowed) {
      expect(result.reason).toBeTruthy();
    }
  });
});
