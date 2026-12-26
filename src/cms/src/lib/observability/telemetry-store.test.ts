import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import type { CmsHealthReport } from 'contracts';

import { resolveTelemetryIngestKey, verifyTelemetryIngestKey } from './ingest-auth';
import { resolveTelemetryDbPath, TelemetryStore } from './telemetry-store';

const OK_HEALTH: CmsHealthReport = {
  ok: true,
  status: 'ok',
  now: '2026-12-27T05:00:00.000Z',
  components: {
    sqlite: { status: 'ok', durationMs: 2 },
    s3: { status: 'disabled', durationMs: 0 },
    mail: { status: 'ok', durationMs: 0 },
  },
};

const tempDirs: string[] = [];

function createTempDbPath(name = 'telemetry.db'): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'whg-telemetry-'));
  tempDirs.push(dir);
  return path.join(dir, name);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (!dir) continue;
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      /* Windows libsql может отпускать файловый дескриптор с задержкой */
    }
  }
});

describe('telemetry ingest auth', () => {
  it('prefers explicit WHG_TELEMETRY_INGEST_KEY over derived PAYLOAD_SECRET HMAC', () => {
    const env = { WHG_TELEMETRY_INGEST_KEY: 'explicit-key-123', PAYLOAD_SECRET: 'secret-abc' };
    expect(resolveTelemetryIngestKey(env)).toBe('explicit-key-123');
    expect(verifyTelemetryIngestKey('explicit-key-123', env)).toBe(true);
    expect(verifyTelemetryIngestKey('wrong-key', env)).toBe(false);
  });

  it('derives deterministic HMAC from PAYLOAD_SECRET when explicit key is unset', () => {
    const env = { PAYLOAD_SECRET: 'local-payload-secret' };
    const key = resolveTelemetryIngestKey(env);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(verifyTelemetryIngestKey(key, env)).toBe(true);
    expect(verifyTelemetryIngestKey('local-payload-secret', env)).toBe(false);
  });

  it('rejects all requests when neither secret is configured', () => {
    expect(resolveTelemetryIngestKey({})).toBeNull();
    expect(verifyTelemetryIngestKey('anything', {})).toBe(false);
    expect(verifyTelemetryIngestKey('', { PAYLOAD_SECRET: 'x' })).toBe(false);
  });
});

describe('resolveTelemetryDbPath', () => {
  it.each([
    [{ WHG_TELEMETRY_DB_PATH: '/var/lib/custom.db' }, '/var/lib/custom.db'],
    [{ DATABASE_URI: 'file:./data/qa.db' }, 'qa.telemetry.db'],
    [{ DATABASE_URI: 'file:/data/veo55.db' }, 'veo55.telemetry.db'],
    [{ DATABASE_URI: 'file:///C:/data/local.db' }, 'local.telemetry.db'],
    [{ DATABASE_URI: ':memory:' }, ':memory:'],
  ])('maps env %j to path ending with %s', (env, expectedSuffix) => {
    const resolved = resolveTelemetryDbPath(env);
    expect(resolved.endsWith(expectedSuffix)).toBe(true);
  });
});

describe('TelemetryStore', () => {
  it('records events across 3 streams, scrubs secrets, and computes summary/CWV/funnel/empty searches', () => {
    const now = Date.parse('2026-12-27T12:00:00.000Z');
    const store = new TelemetryStore({ dbPath: ':memory:', now: () => now });
    try {
      store.recordMany([
        {
          ts: '2026-12-27T11:30:00.000Z',
          stream: 'client-ux',
          level: 'info',
          module: 'web-vitals',
          event: 'cwv_lcp',
          message: 'LCP measured',
          route: '/catalog',
          durationMs: 1800,
        },
        {
          ts: '2026-12-27T11:31:00.000Z',
          stream: 'client-ux',
          level: 'info',
          module: 'web-vitals',
          event: 'cwv_lcp',
          message: 'LCP measured',
          route: '/catalog',
          durationMs: 3100,
        },
        {
          ts: '2026-12-27T11:32:00.000Z',
          stream: 'client-ux',
          level: 'info',
          module: 'web-vitals',
          event: 'cwv_cls',
          message: 'CLS measured',
          route: '/',
          meta: { metric: 'CLS', value: 0.05 },
        },
        {
          ts: '2026-12-27T11:35:00.000Z',
          stream: 'client-ux',
          level: 'info',
          module: 'funnel',
          event: 'form_submit',
          message: 'Form submitted',
          route: '/contacts',
        },
        {
          ts: '2026-12-27T11:36:00.000Z',
          stream: 'client-ux',
          level: 'error',
          module: 'funnel',
          event: 'form_submit',
          message: 'Form failed Bearer sk-secret-token-1234567890123456',
          route: '/contacts?token=abc',
          status: 500,
          correlation_id: 'req-trace-0001',
        },
        {
          ts: '2026-12-27T11:37:00.000Z',
          stream: 'client-ux',
          level: 'info',
          module: 'shop',
          event: 'catalog_search',
          message: 'Catalog suggest completed',
          route: '/catalog',
          durationMs: 42,
          meta: { resultsCount: 0, query: 'несуществующий товар' },
        },
        {
          ts: '2026-12-27T11:40:00.000Z',
          stream: 'client-ssr',
          level: 'warn',
          module: 'ssr',
          event: 'ssr_slow_render',
          message: 'Slow SSR',
          route: '/blog',
          durationMs: 950,
          correlation_id: 'req-trace-0002',
        },
        {
          ts: '2026-12-27T11:45:00.000Z',
          stream: 'cms',
          level: 'error',
          module: 'health',
          event: 'health_degraded',
          message: 'S3 timeout',
          status: 503,
          correlation_id: 'req-trace-0003',
        },
      ]);

      const summary = store.getSummary('24h', OK_HEALTH);
      expect(summary.totals.events).toBe(8);
      expect(summary.totals.errors).toBe(2);
      expect(summary.totals.warns).toBe(1);
      expect(summary.totals.byStream).toEqual({ 'client-ux': 6, 'client-ssr': 1, cms: 1 });

      const lcp = summary.webVitals.find((m) => m.name === 'LCP');
      expect(lcp).toMatchObject({ count: 2, p50: 1800, p95: 3100, rating: 'needs-improvement' });

      const cls = summary.webVitals.find((m) => m.name === 'CLS');
      expect(cls).toMatchObject({ count: 1, p95: 0.05, unit: 'score', rating: 'good' });

      const form = summary.funnel.find((f) => f.event === 'form_submit');
      expect(form).toEqual({
        event: 'form_submit',
        label: 'Отправка форм',
        total: 2,
        ok: 1,
        fail: 1,
      });

      expect(summary.emptySearches).toHaveLength(1);
      expect(summary.emptySearches[0]?.query).toBe('несуществующий товар');

      const errs = store.queryEvents({ range: '24h', level: 'error' });
      expect(errs.total).toBe(2);
      const formErr = errs.events.find((e) => e.event === 'form_submit');
      expect(formErr?.message).toContain('[REDACTED]');
      expect(formErr?.message).not.toContain('sk-secret-token');
      expect(formErr?.route).toBe('/contacts');
    } finally {
      store.close();
    }
  });

  it('retains daily rollups for 1-year slices even after raw logs are pruned by rawRetentionDays', () => {
    const now = Date.parse('2026-12-27T12:00:00.000Z');
    const store = new TelemetryStore({ dbPath: ':memory:', now: () => now });
    try {
      store.updateConfig({ rawRetentionDays: 7, dailyRetentionDays: 365 });

      store.recordMany([
        {
          // 60 дней назад — сырое событие удалится, суточный агрегат останется.
          ts: '2026-10-28T10:00:00.000Z',
          stream: 'client-ux',
          level: 'info',
          module: 'funnel',
          event: 'checkout_submit',
          message: 'Order placed',
          repeat_count: 4,
        },
        {
          // 400 дней назад — удалится и сырое, и суточный агрегат.
          ts: '2025-11-20T10:00:00.000Z',
          stream: 'cms',
          level: 'error',
          module: 'cms',
          event: 'ancient_error',
          message: 'Old error',
        },
        {
          // 1 день назад — остаётся в обоих слоях.
          ts: '2026-12-26T10:00:00.000Z',
          stream: 'client-ux',
          level: 'info',
          module: 'funnel',
          event: 'checkout_submit',
          message: 'Order placed',
          repeat_count: 2,
        },
      ]);

      const report = store.prune(now);
      expect(report.deletedRawByAge).toBe(2);
      expect(report.deletedDailyByAge).toBe(1);

      const yearSummary = store.getSummary('365d', OK_HEALTH);
      expect(yearSummary.storage.rawCount).toBe(1);
      expect(yearSummary.storage.dailyCount).toBe(2);
      expect(yearSummary.totals.events).toBe(6);
      const checkout = yearSummary.funnel.find((f) => f.event === 'checkout_submit');
      expect(checkout?.total).toBe(6);
      expect(checkout?.ok).toBe(6);
    } finally {
      store.close();
    }
  });

  it('prunes oldest raw events when file size exceeds maxDbMb budget and persists config across restarts', () => {
    const dbPath = createTempDbPath('size-limit.telemetry.db');
    const now = Date.parse('2026-12-27T12:00:00.000Z');
    const store1 = new TelemetryStore({ dbPath, now: () => now });
    try {
      store1.updateConfig({
        rawRetentionDays: 90,
        dailyRetentionDays: 730,
        maxDbMb: 120,
        victorialogsUrl: 'https://logs.example.test',
        umamiUrl: 'https://stats.example.test',
      });

      const batch = Array.from({ length: 120 }, (_, i) => ({
        ts: new Date(now - (120 - i) * 60_000).toISOString(),
        stream: 'cms' as const,
        level: 'info' as const,
        module: 'audit',
        event: 'page_publish',
        message: `Published page ${i} ` + 'x'.repeat(250),
      }));
      store1.recordMany(batch);

      // Искусственно задаём жёсткий предел 1 байт, чтобы проверить ветку size-based prune.
      const report = store1.prune(now, 1);
      expect(report.deletedRawBySize).toBe(120);
      expect(store1.queryEvents({ range: '7d' }).total).toBe(0);
    } finally {
      store1.close();
    }

    const store2 = new TelemetryStore({ dbPath, now: () => now });
    try {
      expect(store2.getConfig()).toEqual({
        rawRetentionDays: 90,
        dailyRetentionDays: 730,
        maxDbMb: 120,
        victorialogsUrl: 'https://logs.example.test',
        umamiUrl: 'https://stats.example.test',
      });
    } finally {
      store2.close();
    }
  });

  it('filters events by stream, level, and search query', () => {
    const now = Date.parse('2026-12-27T12:00:00.000Z');
    const store = new TelemetryStore({ dbPath: ':memory:', now: () => now });
    try {
      store.recordMany([
        {
          ts: '2026-12-27T11:50:00.000Z',
          stream: 'client-ux',
          level: 'error',
          module: 'error-boundary',
          event: 'react_error',
          message: 'Crash in checkout',
          route: '/cart',
          correlation_id: 'cid-alpha-1111',
        },
        {
          ts: '2026-12-27T11:51:00.000Z',
          stream: 'cms',
          level: 'warn',
          module: 'nav',
          event: 'navigation_slow_resolve',
          message: 'Slow navigation resolve',
          correlation_id: 'cid-beta-2222',
        },
      ]);

      expect(store.queryEvents({ range: '24h', stream: 'cms' }).events).toHaveLength(1);
      expect(store.queryEvents({ range: '24h', level: 'error' }).events).toHaveLength(1);
      expect(store.queryEvents({ range: '24h', q: 'cid-alpha-1111' }).events).toHaveLength(1);
      // Поиск по snake_case-событиям обязан экранировать `_`, а не вырезать его.
      expect(store.queryEvents({ range: '24h', q: 'react_error' }).events).toHaveLength(1);
      expect(store.queryEvents({ range: '24h', q: 'navigation_slow_resolve' }).events).toHaveLength(
        1,
      );
      expect(store.queryEvents({ range: '24h', q: 'nonexistent' }).events).toHaveLength(0);
    } finally {
      store.close();
    }
  });

  it('keeps oversized meta_json valid JSON and filters unsafe URLs on config read', () => {
    const now = Date.parse('2026-12-27T12:00:00.000Z');
    const store = new TelemetryStore({ dbPath: ':memory:', now: () => now });
    try {
      const bigMeta: Record<string, string> = {};
      for (let i = 0; i < 30; i += 1) {
        bigMeta[`key_${i}`] = 'v'.repeat(240);
      }
      store.recordMany([
        {
          ts: '2026-12-27T11:55:00.000Z',
          stream: 'cms',
          level: 'info',
          module: 'audit',
          event: 'big_meta_event',
          message: 'Oversized meta test',
          meta: bigMeta,
        },
      ]);
      const rows = store.queryEvents({ range: '24h', q: 'big_meta_event' }).events;
      expect(rows).toHaveLength(1);
      expect(rows[0]?.meta).not.toBeNull();
      expect(rows[0]?.meta?.['_truncated']).toBe(true);

      // Защита на чтении даже если в SQLite попала небезопасная схема URL.
      store.updateConfig({
        victorialogsUrl: 'javascript:alert(1)',
        umamiUrl: 'https://stats.example.test/',
      });
      expect(store.getConfig().victorialogsUrl).toBe('');
      expect(store.getConfig().umamiUrl).toBe('https://stats.example.test');
    } finally {
      store.close();
    }
  });
});
