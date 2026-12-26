import { describe, expect, it, vi } from 'vitest';

import type { LogRecord } from 'contracts';

import {
  createTelemetryForwarder,
  resolveClientTelemetryKey,
  shouldForwardToCms,
} from './forward-to-cms';

function sampleRecord(overrides: Partial<LogRecord> = {}): LogRecord {
  return {
    ts: '2026-12-27T12:00:00.000Z',
    level: 'info',
    stream: 'client-ux',
    service: 'client',
    site: 'whg-site',
    module: 'web-vitals',
    event: 'cwv_lcp',
    message: 'LCP measured',
    durationMs: 1400,
    ...overrides,
  };
}

describe('forward-to-cms', () => {
  it.each([
    [sampleRecord({ stream: 'client-ux', level: 'info' }), true],
    [sampleRecord({ stream: 'client-ux', level: 'error' }), true],
    [sampleRecord({ stream: 'client-ux', level: 'debug' }), false],
    [sampleRecord({ stream: 'client-ssr', level: 'info' }), false],
    [sampleRecord({ stream: 'client-ssr', level: 'warn' }), true],
    [sampleRecord({ stream: 'client-ssr', level: 'error' }), true],
  ])('shouldForwardToCms filters stream/level correctly', (rec, expected) => {
    expect(shouldForwardToCms(rec)).toBe(expected);
  });

  it('forwards batched records to CMS ingest endpoint with derived HMAC key', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 202 }));
    const env = { PAYLOAD_SECRET: 'test-secret-key' };
    const forwarder = createTelemetryForwarder({
      cmsUrl: 'http://cms:3001',
      env,
      fetchFn: fetchMock,
      flushDelayMs: 10,
    });

    forwarder.enqueue(sampleRecord({ event: 'cwv_lcp' }));
    forwarder.enqueue(sampleRecord({ stream: 'client-ssr', level: 'error', event: 'ssr_crash' }));
    await forwarder.flush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://cms:3001/api/observability/ingest');
    expect((init.headers as Record<string, string>)['x-whg-telemetry-key']).toBe(
      resolveClientTelemetryKey(env),
    );
    const body = JSON.parse(String(init.body)) as { records: unknown[] };
    expect(body.records).toHaveLength(2);
  });

  it('drops queue silently when no key is configured and never throws on network error', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    const forwarder = createTelemetryForwarder({
      cmsUrl: 'http://cms:3001',
      env: { WHG_TELEMETRY_INGEST_KEY: 'k1' },
      fetchFn: fetchMock,
    });

    forwarder.enqueue(sampleRecord());
    await expect(forwarder.flush()).resolves.toBeUndefined();
    expect(forwarder.pendingCount()).toBe(0);

    const noKeyForwarder = createTelemetryForwarder({ env: {}, fetchFn: fetchMock });
    noKeyForwarder.enqueue(sampleRecord());
    await noKeyForwarder.flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
