import { describe, expect, it } from 'vitest';

import {
  classifyWebVital,
  OBSERVABILITY_INGEST_MAX_RECORDS,
  parseObservabilityIngestBatch,
  parseObservabilityRange,
  rangeToDays,
  rangeToMs,
  validateTelemetryRetentionPatch,
} from './dashboard';

describe('observability dashboard contracts', () => {
  it.each([
    ['24h', '24h', 1],
    ['7d', '7d', 7],
    ['30d', '30d', 30],
    ['90d', '90d', 90],
    ['365d', '365d', 365],
    [' 30D ', '30d', 30],
    ['invalid', '7d', 7],
    ['', '7d', 7],
    [null, '7d', 7],
  ] as const)('parseObservabilityRange(%s) -> %s (%d days)', (input, expected, days) => {
    const range = parseObservabilityRange(input);
    expect(range).toBe(expected);
    expect(rangeToDays(range)).toBe(days);
    expect(rangeToMs(range)).toBe(days * 24 * 60 * 60 * 1000);
  });

  it.each([
    ['LCP', 2400, 'good'],
    ['LCP', 3200, 'needs-improvement'],
    ['LCP', 4500, 'poor'],
    ['INP', 180, 'good'],
    ['INP', 350, 'needs-improvement'],
    ['INP', 650, 'poor'],
    ['CLS', 0.08, 'good'],
    ['CLS', 0.2, 'needs-improvement'],
    ['CLS', 0.35, 'poor'],
    ['TTFB', 500, 'good'],
    ['TTFB', 1500, 'needs-improvement'],
    ['TTFB', 2500, 'poor'],
    ['UNKNOWN', 99999, 'good'],
  ] as const)('classifyWebVital(%s, %s) -> %s', (metric, value, expected) => {
    expect(classifyWebVital(metric, value)).toBe(expected);
  });

  it.each([
    [{ rawRetentionDays: 30, dailyRetentionDays: 365, maxDbMb: 200 }, true],
    [
      { victorialogsUrl: 'https://logs.sawking.tech/', umamiUrl: 'https://stats.sawking.tech' },
      true,
    ],
    [{ victorialogsUrl: '', umamiUrl: '' }, true],
    [{ rawRetentionDays: 0 }, false],
    [{ rawRetentionDays: 731 }, false],
    [{ rawRetentionDays: 14.5 }, false],
    [{ dailyRetentionDays: 6 }, false],
    [{ dailyRetentionDays: 2000 }, false],
    [{ maxDbMb: 5 }, false],
    [{ maxDbMb: 4096 }, false],
    [{ victorialogsUrl: 'javascript:alert(1)' }, false],
    [{ umamiUrl: 'not-a-url' }, false],
    [{}, false],
    [null, false],
    [[], false],
  ])('validateTelemetryRetentionPatch(%j) -> ok=%s', (input, expectedOk) => {
    const res = validateTelemetryRetentionPatch(input);
    expect(res.ok).toBe(expectedOk);
    if (res.ok && 'victorialogsUrl' in res.patch && res.patch.victorialogsUrl) {
      expect(res.patch.victorialogsUrl.endsWith('/')).toBe(false);
    }
  });

  it('validates and normalizes ingest record batches', () => {
    const res = parseObservabilityIngestBatch({
      records: [
        {
          stream: 'client-ux',
          level: 'info',
          module: 'cwv',
          event: 'cwv_lcp',
          message: 'LCP 1240ms',
          route: '/catalog',
          durationMs: 1240.123,
          correlation_id: 'req-12345678',
          repeat_count: 2,
          meta: { query: 'фильтр', results_count: 0, nested: { dropped: true } },
        },
      ],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.records).toHaveLength(1);
    expect(res.records[0]?.durationMs).toBe(1240.12);
    expect(res.records[0]?.meta).toEqual({ query: 'фильтр', results_count: 0 });
  });

  it.each([
    [null, 'expected JSON object'],
    [{ records: [] }, 'non-empty array'],
    [
      {
        records: Array.from({ length: OBSERVABILITY_INGEST_MAX_RECORDS + 1 }, () => ({
          stream: 'cms',
          level: 'info',
          event: 'ping',
        })),
      },
      'too many records',
    ],
    [{ records: [{ stream: 'bad', level: 'info', event: 'x' }] }, 'stream is invalid'],
    [{ records: [{ stream: 'cms', level: 'trace', event: 'x' }] }, 'level is invalid'],
    [{ records: [{ stream: 'cms', level: 'info', event: '   ' }] }, 'event is required'],
  ])('parseObservabilityIngestBatch rejects invalid payload %j', (payload, errSubstr) => {
    const res = parseObservabilityIngestBatch(payload);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain(errSubstr);
  });
});
