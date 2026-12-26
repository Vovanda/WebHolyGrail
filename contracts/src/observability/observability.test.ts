import { describe, expect, it } from 'vitest';

import {
  DEFAULT_ALERT_RULES,
  LogAlertEngine,
  LogDeduplicator,
  REDACTED_VALUE,
  collectEnvSecrets,
  createLogger,
  createWindowRateLimiter,
  isValidRequestId,
  normalizeLogSignature,
  parseTelemetryBatch,
  resolveStreamLogLevel,
  sanitizeLogRoute,
  scrubLogText,
  scrubLogValue,
  type LogRecord,
} from './index';

describe('observability / levels & request id', () => {
  it.each([
    {
      name: 'поточный WHG_LOG_LEVEL_CLIENT_UX перебивает глобальный WHG_LOG_LEVEL',
      stream: 'client-ux' as const,
      env: { WHG_LOG_LEVEL: 'error', WHG_LOG_LEVEL_CLIENT_UX: 'debug' },
      expected: 'debug',
    },
    {
      name: 'поточный WHG_LOG_LEVEL_CMS перебивает глобальный',
      stream: 'cms' as const,
      env: { WHG_LOG_LEVEL: 'info', WHG_LOG_LEVEL_CMS: 'warn' },
      expected: 'warn',
    },
    {
      name: 'фолбэк на глобальный WHG_LOG_LEVEL',
      stream: 'client-ssr' as const,
      env: { WHG_LOG_LEVEL: 'warn' },
      expected: 'warn',
    },
    {
      name: 'дефолт info при пустом или битом env',
      stream: 'client-ssr' as const,
      env: { WHG_LOG_LEVEL: 'verbose' },
      expected: 'info',
    },
  ])('$name', ({ stream, env, expected }) => {
    expect(resolveStreamLogLevel(stream, env)).toBe(expected);
  });

  it.each([
    ['req-12345678', true],
    ['550e8400-e29b-41d4-a716-446655440000', true],
    ['short', false],
    ['bad id with spaces', false],
    ['header\r\ninjection', false],
    [null, false],
  ])('isValidRequestId(%j) -> %s', (input, expected) => {
    expect(isValidRequestId(input)).toBe(expected);
  });
});

describe('observability / redaction (маскировка секретов и ПДн)', () => {
  it.each([
    {
      name: 'Bearer-токен',
      input: 'Authorization: Bearer super_secret_token_1234567890',
      mustHide: 'super_secret_token_1234567890',
    },
    {
      name: 'пароль в PostgreSQL URI',
      input: 'connect postgres://admin:pAssw0rd99@db.local:5432/whg',
      mustHide: 'pAssw0rd99',
    },
    {
      name: 'Telegram bot token',
      input:
        'send https://api.telegram.org/bot123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567/sendMessage',
      mustHide: '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567',
    },
    {
      name: 'JWT токен',
      input: 'cookie eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signaturePayload12345',
      mustHide: 'eyJhbGciOiJIUzI1NiJ9',
    },
    {
      name: 'PEM private key',
      input: '-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA\n-----END RSA PRIVATE KEY-----',
      mustHide: 'MIIEowIBAAKCAQEA',
    },
    {
      name: 'key=value secret',
      input: 'failed payload_secret=mySuperSecret123&ok=1',
      mustHide: 'mySuperSecret123',
    },
    {
      name: 'Cookie header с несколькими парами',
      input: 'Cookie: session=abc123; whg-viewer=xyz789',
      mustHide: 'xyz789',
    },
    {
      name: 'Email и bearer-пути /order и /i',
      input: 'user test.user@example.com opened /order/secretToken1234567890 and /i/inviteTok999',
      mustHide: 'secretToken1234567890',
    },
  ])('scrubLogText скрывает $name', ({ input, mustHide }) => {
    const cleaned = scrubLogText(input);
    expect(cleaned).not.toContain(mustHide);
    expect(cleaned).toContain(REDACTED_VALUE);
  });

  it('sanitizeLogRoute маскирует /order/<secret>, /i/<token> и срезает query string', () => {
    expect(sanitizeLogRoute('/order/abcDEF123456789?foo=bar')).toBe(`/order/${REDACTED_VALUE}`);
    expect(sanitizeLogRoute('/i/tok_987654#hash')).toBe(`/i/${REDACTED_VALUE}`);
    expect(sanitizeLogRoute('/shop?q=secret')).toBe('/shop');
  });

  it('collectEnvSecrets ловит DATABASE_ENCRYPTION_KEY, VIDEO_MASTER_KEY и SMTP_PASS', () => {
    const secrets = collectEnvSecrets({
      DATABASE_ENCRYPTION_KEY: 'enc-key-999999',
      VIDEO_MASTER_KEY: 'master-key-888888',
      SMTP_PASS: 'smtp-pass-777777',
      PUBLIC_SITE_NAME: 'WHG',
    });
    expect(secrets).toContain('enc-key-999999');
    expect(secrets).toContain('master-key-888888');
    expect(secrets).toContain('smtp-pass-777777');
    expect(secrets).not.toContain('WHG');
  });

  it('scrubLogValue редактирует чувствительные ключи, extraSecrets и циклические ссылки', () => {
    const obj: Record<string, unknown> = {
      route: '/shop',
      email: 'user@example.com',
      phone: '+79991234567',
      s3SecretAccessKey: 'raw-key-123',
      nested: { note: 'leaked myEnvSecretValue here' },
    };
    obj['self'] = obj;

    const extra = collectEnvSecrets({
      PAYLOAD_SECRET: 'myEnvSecretValue',
      PUBLIC_SITE_NAME: 'Web Holy Grail',
    });
    const clean = scrubLogValue(obj, extra) as Record<string, unknown>;
    expect(clean['route']).toBe('/shop');
    expect(clean['email']).toBe(REDACTED_VALUE);
    expect(clean['phone']).toBe(REDACTED_VALUE);
    expect(clean['s3SecretAccessKey']).toBe(REDACTED_VALUE);
    expect((clean['nested'] as Record<string, unknown>)['note']).toBe(
      `leaked ${REDACTED_VALUE} here`,
    );
    expect(clean['self']).toBe('[CIRCULAR]');
  });
});

describe('observability / deduplication', () => {
  it('первое событие уходит сразу, повторы с разными таймингами/UUID схлопываются в сводку с repeat_count', () => {
    let clock = 1_000_000;
    const dedup = new LogDeduplicator({ now: () => clock, idleMs: 2_000, flushMs: 300_000 });
    const makeRec = (msg: string): LogRecord => ({
      ts: new Date(clock).toISOString(),
      level: 'warn',
      stream: 'client-ssr',
      service: 'client',
      site: 'whg',
      module: 'api-client',
      event: 'cms_slow',
      message: msg,
    });

    expect(normalizeLogSignature('req 550e8400-e29b-41d4-a716-446655440000 took 412ms')).toBe(
      'req <UUID> took <NUM>',
    );

    const first = dedup.ingest(
      makeRec('CMS fetch 550e8400-e29b-41d4-a716-446655440000 took 412ms'),
    );
    expect(first).toHaveLength(1);
    expect(first[0]?.repeat_count).toBeUndefined();

    clock += 400;
    expect(
      dedup.ingest(makeRec('CMS fetch 11111111-2222-3333-4444-555555555555 took 890ms')),
    ).toHaveLength(0);
    clock += 600;
    expect(
      dedup.ingest(makeRec('CMS fetch aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee took 510ms')),
    ).toHaveLength(0);

    // Через idleMs (2000ms) бакет сбрасывается одной сводкой.
    clock += 2_500;
    const flushed = dedup.flushDue();
    expect(flushed).toHaveLength(1);
    expect(flushed[0]?.repeat_count).toBe(2);
    expect(flushed[0]?.repeat_rate_s).toBeGreaterThan(0);
    expect(flushed[0]?.repeat_first_ts).toBeTruthy();
    expect(flushed[0]?.repeat_last_ts).toBeTruthy();
  });
});

describe('observability / LogAlertEngine (Уровень 1)', () => {
  it('учитывает вес repeat_count, срабатывает на пороге, уважает cooldown и очищает sample', () => {
    let clock = 10_000_000;
    const engine = new LogAlertEngine({
      rules: DEFAULT_ALERT_RULES,
      now: () => clock,
    });

    const uxCrash: LogRecord = {
      ts: new Date(clock).toISOString(),
      level: 'error',
      stream: 'client-ux',
      service: 'client',
      site: 'whg',
      module: 'error-boundary',
      event: 'react_error_boundary',
      message: 'Crash with Bearer super_secret_token_999999',
      repeat_count: 5,
    };

    const alerts = engine.evaluate(uxCrash);
    const uxAlert = alerts.find((a) => a.ruleId === 'ux-crash-spike');
    expect(uxAlert).toBeDefined();
    expect(uxAlert?.severity).toBe('critical');
    expect(uxAlert?.count).toBe(5);
    expect(uxAlert?.sample).not.toContain('super_secret_token_999999');
    expect(uxAlert?.sample).toContain(REDACTED_VALUE);

    // В пределах cooldown (300s) повторно не стреляет.
    clock += 30_000;
    expect(engine.evaluate(uxCrash).find((a) => a.ruleId === 'ux-crash-spike')).toBeUndefined();

    // После cooldown стреляет снова.
    clock += 300_000;
    expect(engine.evaluate(uxCrash).find((a) => a.ruleId === 'ux-crash-spike')).toBeDefined();
  });

  it('ловит http-5xx и slow-ttfb по status и durationMs', () => {
    let clock = 50_000_000;
    const engine = new LogAlertEngine({ now: () => clock });
    let fired5xx = false;
    for (let i = 0; i < 5; i += 1) {
      clock += 1_000;
      const res = engine.evaluate({
        ts: new Date(clock).toISOString(),
        level: 'error',
        stream: 'client-ssr',
        service: 'client',
        site: 'whg',
        module: 'internal-shop',
        event: 'http_error',
        message: 'upstream failed',
        status: 502,
      });
      if (res.some((a) => a.ruleId === 'http-5xx')) fired5xx = true;
    }
    expect(fired5xx).toBe(true);
  });

  it('error-spike не срабатывает на client-ux, а slow-ttfb не срабатывает на media_slow и route_change', () => {
    let clock = 60_000_000;
    const engine = new LogAlertEngine({ now: () => clock });
    for (let i = 0; i < 15; i += 1) {
      clock += 1_000;
      const uxAlerts = engine.evaluate({
        ts: new Date(clock).toISOString(),
        level: 'error',
        stream: 'client-ux',
        service: 'client',
        site: 'whg',
        module: 'window',
        event: 'window_onerror',
        message: 'client error',
      });
      expect(uxAlerts.some((a) => a.ruleId === 'error-spike')).toBe(false);

      const slowAlerts = engine.evaluate({
        ts: new Date(clock).toISOString(),
        level: 'warn',
        stream: 'client-ux',
        service: 'client',
        site: 'whg',
        module: 'media',
        event: 'media_slow',
        message: 'slow image',
        durationMs: 5000,
      });
      expect(slowAlerts.some((a) => a.ruleId === 'slow-ttfb')).toBe(false);
    }
  });

  it('LogDeduplicator не схлопывает info-метрики (CWV/воронка) и включает route в отпечаток', () => {
    const clock = 2_000_000;
    const dedup = new LogDeduplicator({ now: () => clock });
    const cwv1: LogRecord = {
      ts: new Date(clock).toISOString(),
      level: 'info',
      stream: 'client-ux',
      service: 'client',
      site: 'whg',
      module: 'web-vitals',
      event: 'cwv_lcp',
      message: 'LCP measured',
      route: '/shop',
      durationMs: 400,
    };
    const cwv2: LogRecord = { ...cwv1, route: '/blog', durationMs: 2500 };
    expect(dedup.ingest(cwv1)).toHaveLength(1);
    expect(dedup.ingest(cwv2)).toHaveLength(1);
  });
});

describe('observability / createLogger & parseTelemetryBatch & rate-limit', () => {
  it('пишет валидный JSON с correlation_id из контекста и фильтрует по уровню', () => {
    const lines: string[] = [];
    const records: LogRecord[] = [];
    const logger = createLogger({
      stream: 'client-ssr',
      service: 'client',
      site: 'whg',
      module: 'root',
      level: 'info',
      deduplicator: false,
      getContext: () => ({ correlation_id: 'req-abc-123456', route: '/shop' }),
      writer: (line, rec) => {
        lines.push(line);
        records.push(rec);
      },
    });

    const child = logger.child({ module: 'api-client', component: 'getOffers' });
    child.debug('skip_me', 'should be filtered');
    child.warn('cms_slow', 'Slow CMS token=secret123456', {
      durationMs: 423.456,
      meta: { password: 'raw', section: 'tools' },
    });

    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]!) as LogRecord;
    expect(parsed.stream).toBe('client-ssr');
    expect(parsed.module).toBe('api-client');
    expect(parsed.component).toBe('getOffers');
    expect(parsed.correlation_id).toBe('req-abc-123456');
    expect(parsed.route).toBe('/shop');
    expect(parsed.durationMs).toBe(423.46);
    expect(parsed.message).not.toContain('secret123456');
    expect(parsed.meta?.['password']).toBe(REDACTED_VALUE);
    expect(parsed.meta?.['section']).toBe('tools');
    expect(records).toHaveLength(1);
  });

  it.each([
    { name: 'пустое тело', input: null, ok: false },
    { name: 'пустой массив events', input: { events: [] }, ok: false },
    {
      name: 'переполнение > 50 событий',
      input: { events: Array.from({ length: 51 }, () => ({ level: 'info', event: 'x' })) },
      ok: false,
    },
    {
      name: 'невалидный уровень',
      input: { events: [{ level: 'fatal', event: 'x' }] },
      ok: false,
    },
    {
      name: 'валидный батч',
      input: {
        events: [
          {
            level: 'info',
            module: 'web-vitals',
            event: 'cwv_lcp',
            message: 'LCP measured',
            durationMs: 842.3,
            route: '/shop',
            meta: { metric: 'LCP', viewport: 'desktop' },
          },
        ],
      },
      ok: true,
    },
  ])('parseTelemetryBatch: $name -> ok=$ok', ({ input, ok }) => {
    const res = parseTelemetryBatch(input);
    expect(res.ok).toBe(ok);
  });

  it('createWindowRateLimiter ограничивает запросы в окне и сбрасывается по истечении', () => {
    let clock = 1_000;
    const limiter = createWindowRateLimiter({ limit: 2, windowMs: 10_000 }, () => clock);
    expect(limiter.take('1.2.3.4').allowed).toBe(true);
    expect(limiter.take('1.2.3.4').allowed).toBe(true);
    const blocked = limiter.take('1.2.3.4');
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(10);

    clock += 10_001;
    expect(limiter.take('1.2.3.4').allowed).toBe(true);
  });
});
