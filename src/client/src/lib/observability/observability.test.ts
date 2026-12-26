import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  createLogger,
  createWindowRateLimiter,
  dispatchAlert,
  formatAlertMessage,
  type LogRecord,
} from 'contracts';

import RouteError from '@/app/error';
import { collectClientHealth } from './health';
import { checkTelemetryPreconditions, ingestTelemetryPayload } from './telemetry-ingest';

describe('client observability / health (покомпонентный /api/health)', () => {
  it('агрегирует статусы cms, sqlite, s3, mail и сохраняет R10-поля sha/color/ok', async () => {
    const fakeFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            ok: true,
            status: 'ok',
            now: '2026-12-27T00:00:00.000Z',
            components: {
              sqlite: { status: 'ok', durationMs: 3 },
              s3: { status: 'ok', durationMs: 14 },
              mail: { status: 'disabled', durationMs: 0 },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    );

    const report = await collectClientHealth({
      cmsUrl: 'http://127.0.0.1:3001',
      env: { BUILD_SHA: 'abcdef123456', BUILD_TIME: '2026-12-27T00:00:00Z', COLOR: 'blue' },
      hostname: 'whg-client-blue',
      fetchImpl: fakeFetch as unknown as typeof fetch,
    });

    expect(report.ok).toBe(true);
    expect(report.status).toBe('ok');
    expect(report.sha).toBe('abcdef1');
    expect(report.color).toBe('blue');
    expect(report.components['cms']?.status).toBe('ok');
    expect(report.components['sqlite']?.status).toBe('ok');
    expect(report.components['s3']?.status).toBe('ok');
    expect(report.components['mail']?.status).toBe('disabled');
  });

  it('при таймауте CMS отдаёт status=degraded, cms=timeout, но сохраняет ok=true для liveness', async () => {
    const timeoutErr = new Error('timed out');
    timeoutErr.name = 'TimeoutError';
    const fakeFetch = vi.fn(async () => {
      throw timeoutErr;
    });

    const report = await collectClientHealth({
      cmsUrl: 'http://127.0.0.1:3001',
      env: { BUILD_SHA: '1234567890' },
      fetchImpl: fakeFetch as unknown as typeof fetch,
    });

    expect(report.ok).toBe(true);
    expect(report.status).toBe('degraded');
    expect(report.components['cms']?.status).toBe('timeout');
  });

  it('при 503 от CMS парсит components (sqlite: down), не теряя первопричину', async () => {
    const fakeFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            ok: false,
            status: 'down',
            components: {
              sqlite: { status: 'down: SQLITE_BUSY', durationMs: 5 },
              s3: { status: 'disabled', durationMs: 0 },
            },
          }),
          { status: 503, headers: { 'content-type': 'application/json' } },
        ),
    );

    const report = await collectClientHealth({
      cmsUrl: 'http://127.0.0.1:3001',
      env: { BUILD_SHA: '1234567890' },
      fetchImpl: fakeFetch as unknown as typeof fetch,
    });
    expect(report.status).toBe('degraded');
    expect(report.components['cms']?.status).toBe('down: http 503');
    expect(report.components['sqlite']?.status).toBe('down: SQLITE_BUSY');
  });
});

describe('client observability / POST /internal/telemetry ingest', () => {
  it.each([
    {
      name: 'отсутствие Origin и Referer отклоняется 403',
      origin: null,
      referer: null,
      host: 'whg.sawking.tech',
      contentType: 'application/json',
      contentLength: null,
      rawBody: JSON.stringify({ events: [{ level: 'info', event: 'ping' }] }),
      expectedStatus: 403,
    },
    {
      name: 'чужой Origin отклоняется 403',
      origin: 'https://evil.example',
      referer: null,
      host: 'whg.sawking.tech',
      contentType: 'application/json',
      contentLength: null,
      rawBody: JSON.stringify({ events: [{ level: 'info', event: 'ping' }] }),
      expectedStatus: 403,
    },
    {
      name: 'неподдерживаемый Content-Type отклоняется 415',
      origin: 'https://whg.sawking.tech',
      referer: null,
      host: 'whg.sawking.tech',
      contentType: 'multipart/form-data',
      contentLength: null,
      rawBody: '{}',
      expectedStatus: 415,
    },
    {
      name: 'Content-Length > 32 КБ отклоняется 413 до чтения тела',
      origin: 'https://whg.sawking.tech',
      referer: null,
      host: 'whg.sawking.tech',
      contentType: 'application/json',
      contentLength: String(50 * 1024),
      rawBody: '{}',
      expectedStatus: 413,
    },
    {
      name: 'переполнение тела > 32 КБ отклоняется 413',
      origin: 'https://whg.sawking.tech',
      referer: null,
      host: 'whg.sawking.tech',
      contentType: 'application/json',
      contentLength: null,
      rawBody: 'x'.repeat(33 * 1024),
      expectedStatus: 413,
    },
    {
      name: 'битый JSON отклоняется 400',
      origin: 'https://whg.sawking.tech',
      referer: null,
      host: 'whg.sawking.tech',
      contentType: 'text/plain',
      contentLength: null,
      rawBody: '{broken',
      expectedStatus: 400,
    },
    {
      name: 'валидный text/plain sendBeacon с Referer принимается 202',
      origin: null,
      referer: 'https://whg.sawking.tech/shop',
      host: 'whg.sawking.tech',
      contentType: 'text/plain;charset=UTF-8',
      contentLength: null,
      rawBody: JSON.stringify({
        events: [{ level: 'warn', module: 'media', event: 'media_slow', message: 'Slow img' }],
      }),
      expectedStatus: 202,
    },
  ])('$name', ({ origin, referer, host, contentType, contentLength, rawBody, expectedStatus }) => {
    const records: LogRecord[] = [];
    const logger = createLogger({
      stream: 'client-ux',
      service: 'client',
      site: 'whg',
      module: 'ux',
      deduplicator: false,
      writer: (_line, rec) => records.push(rec),
    });
    const res = ingestTelemetryPayload(
      {
        rawBody,
        contentType,
        contentLength,
        origin,
        referer,
        host,
        ip: '10.0.0.1',
        requestId: 'req-12345678',
      },
      { limiter: createWindowRateLimiter({ limit: 10, windowMs: 60_000 }), logger },
    );
    expect(res.status).toBe(expectedStatus);
    if (expectedStatus === 202) {
      expect(records).toHaveLength(1);
      expect(records[0]?.stream).toBe('client-ux');
      expect(records[0]?.correlation_id).toBe('req-12345678');
    }
  });

  it('checkTelemetryPreconditions поддерживает x-forwarded-host без учёта регистра', () => {
    const res = checkTelemetryPreconditions(
      {
        contentType: 'application/json',
        contentLength: '128',
        origin: 'https://WHG.SawKing.Tech',
        host: '127.0.0.1:3000',
        forwardedHost: 'whg.sawking.tech',
        ip: '10.0.0.3',
      },
      { limiter: createWindowRateLimiter({ limit: 10, windowMs: 60_000 }) },
    );
    expect(res).toBeNull();
  });

  it('возвращает 429 с retry-after при превышении лимита запросов', () => {
    const limiter = createWindowRateLimiter({ limit: 1, windowMs: 30_000 });
    const input = {
      rawBody: JSON.stringify({ events: [{ level: 'info', event: 'cwv_lcp' }] }),
      contentType: 'application/json',
      contentLength: null,
      origin: 'https://whg.sawking.tech',
      host: 'whg.sawking.tech',
      ip: '10.0.0.2',
      requestId: 'req-87654321',
    };
    expect(ingestTelemetryPayload(input, { limiter }).status).toBe(202);
    const second = ingestTelemetryPayload(input, { limiter });
    expect(second.status).toBe(429);
    expect(second.headers?.['retry-after']).toBeDefined();
  });
});

describe('client observability / alert-sink & RouteError', () => {
  it('dispatchAlert отправляет в Telegram и webhook при заданной конфигурации', async () => {
    const calls: string[] = [];
    const fakeFetch = vi.fn(async (url: string | URL) => {
      calls.push(String(url));
      return new Response('ok', { status: 200 });
    });

    const alert = {
      ruleId: 'ux-crash-spike',
      ruleName: 'Всплеск падений клиентского UX',
      severity: 'critical' as const,
      stream: 'client-ux' as const,
      site: 'whg',
      count: 5,
      threshold: 5,
      windowSeconds: 120,
      triggeredAt: '2026-12-27T00:00:00.000Z',
      sample: '[client-ux/error] window_onerror - Boom',
    };
    expect(formatAlertMessage(alert)).toContain('[CRITICAL] whg');

    const res = await dispatchAlert(alert, {
      telegramBotToken: '123456789:TEST_TOKEN_ABCDEFGHIJKLMNOPQRSTUVWX',
      telegramChatId: '42',
      webhookUrl: 'https://hooks.example.com/alerts',
      fetchImpl: fakeFetch as unknown as typeof fetch,
    });
    expect(res).toEqual({ telegram: true, webhook: true });
    expect(calls).toHaveLength(2);
  });

  it('RouteError рендерит экран восстановления, digest и кнопки действий', () => {
    const err = Object.assign(new Error('boom'), { digest: 'DIG-999' });
    const html = renderToStaticMarkup(createElement(RouteError, { error: err, reset: () => {} }));
    expect(html).toContain('role="alert"');
    expect(html).toContain('DIG-999');
    expect(html).toContain('Попробовать снова');
    expect(html).toContain('На главную');
  });
});
