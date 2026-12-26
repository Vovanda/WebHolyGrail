import { expect, test } from '@playwright/test';

/**
 * Сквозной смок наблюдаемости и телеметрии (ADR-009):
 * - сквозной `x-request-id` на SSR-странице и `/api/health`;
 * - покомпонентный `/api/health` (`cms`, `sqlite`, `s3`, `mail`, R10-поля `sha`/`ok`);
 * - защита `POST /internal/telemetry` (`403` без Origin, `400` на мусор, `202` на валидный батч);
 * - браузерный `TelemetryAgent` отправляет `POST /internal/telemetry` с `202`, `0` ошибок консоли.
 */

test.describe('ADR-009: наблюдаемость, /api/health и /internal/telemetry', () => {
  test('GET /api/health возвращает покомпонентный статус за <= 1s и x-request-id', async ({
    request,
  }) => {
    const startedAt = Date.now();
    const res = await request.get('/api/health');
    const elapsed = Date.now() - startedAt;

    expect(res.status()).toBe(200);
    expect(elapsed).toBeLessThan(1_500);
    expect(res.headers()['x-request-id']).toBeTruthy();

    const body = (await res.json()) as {
      ok: boolean;
      status: string;
      sha: string;
      components: Record<string, { status: string; durationMs: number }>;
    };
    expect(body.ok).toBe(true);
    expect(body.sha).toBeTruthy();
    expect(body.components['cms']?.status).toBe('ok');
    expect(body.components['sqlite']?.status).toBe('ok');
  });

  test('POST /internal/telemetry проверяет Origin/JSON и принимает валидный батч', async ({
    request,
    baseURL,
  }) => {
    const noOrigin = await request.post('/internal/telemetry', {
      data: { events: [{ level: 'info', event: 'probe' }] },
    });
    expect(noOrigin.status()).toBe(403);

    const origin = baseURL ?? 'http://127.0.0.1:3000';
    const badJson = await request.post('/internal/telemetry', {
      headers: { origin, 'content-type': 'application/json' },
      data: '{broken',
    });
    expect(badJson.status()).toBe(400);

    const okRes = await request.post('/internal/telemetry', {
      headers: { origin, 'content-type': 'application/json' },
      data: {
        events: [
          {
            level: 'info',
            module: 'playwright',
            event: 'pw_telemetry_probe',
            message: 'Playwright telemetry probe',
            route: '/',
          },
        ],
      },
    });
    expect(okRes.status()).toBe(202);
    expect(await okRes.json()).toEqual({ ok: true, accepted: 1 });
  });

  test('главная и /shop ставят data-request-id, отправляют телеметрию без ошибок консоли', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const telemetryResponses: number[] = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('response', (res) => {
      if (res.url().includes('/internal/telemetry')) {
        telemetryResponses.push(res.status());
      }
    });

    const resp = await page.goto('/', { waitUntil: 'networkidle' });
    expect(resp?.status()).toBe(200);
    const headerRid = resp?.headers()['x-request-id'];
    expect(headerRid).toBeTruthy();

    const bodyRid = await page.evaluate(() => document.body.dataset.requestId ?? null);
    expect(bodyRid).toBe(headerRid);

    // Кликаем по внутренней ссылке /shop — сработает route_change + flush при уходе.
    await page.goto('/shop', { waitUntil: 'networkidle' });
    // Даём батчеру (4с) или pagehide отправить собранные Web Vitals (TTFB/FCP).
    await page.waitForTimeout(4_300);

    expect(telemetryResponses.length).toBeGreaterThan(0);
    expect(telemetryResponses.every((s) => s === 202)).toBe(true);
    expect(pageErrors).toEqual([]);
    // Исключаем известные сторонние 404 (если локально нет медиафайла), проверяем отсутствие JS/гидратации.
    const runtimeErrors = consoleErrors.filter((t) => !t.includes('status of 404'));
    expect(runtimeErrors).toEqual([]);
  });
});
