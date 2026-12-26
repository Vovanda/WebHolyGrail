import type {
  CmsHealthReport,
  HealthCheckResult,
  HealthComponentStatus,
  OverallHealthStatus,
} from 'contracts';

/**
 * Покомпонентная проверка здоровья CMS (`sqlite`, `s3`, `mail`, таймаут 1с, ADR-009).
 *
 * @remarks
 * Вынесена в `lib/` (R11) и тестируется без сети и без живого Payload.
 */

// 850ms оставляет запас 150ms для внешнего таймаута `client` (1000ms),
// чтобы при таймауте S3 клиент успел получить точные статусы компонентов.
export const CMS_HEALTH_TIMEOUT_MS = 850;

export interface CmsHealthDeps {
  readonly checkSqlite: () => Promise<void>;
  readonly checkS3?: (() => Promise<void>) | undefined;
  readonly env?: Readonly<Record<string, string | undefined>> | undefined;
  readonly timeoutMs?: number | undefined;
  readonly now?: (() => number) | undefined;
}

async function runWithTimeout(
  probe: () => Promise<void>,
  timeoutMs: number,
  nowFn: () => number,
): Promise<HealthCheckResult> {
  const startedAt = nowFn();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      probe(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error('timeout');
          err.name = 'TimeoutError';
          reject(err);
        }, timeoutMs);
      }),
    ]);
    return { status: 'ok', durationMs: Math.max(0, Math.round(nowFn() - startedAt)) };
  } catch (err) {
    const durationMs = Math.max(0, Math.round(nowFn() - startedAt));
    const isTimeout =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    const status: HealthComponentStatus = isTimeout
      ? 'timeout'
      : `down: ${err instanceof Error ? err.message.slice(0, 80) : 'error'}`;
    return { status, durationMs };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function classifyStatus(
  components: Readonly<Record<string, HealthCheckResult>>,
): OverallHealthStatus {
  const sqlite = components['sqlite'];
  if (sqlite && sqlite.status !== 'ok') return 'down';
  for (const check of Object.values(components)) {
    if (check.status !== 'ok' && check.status !== 'disabled') return 'degraded';
  }
  return 'ok';
}

export async function collectCmsHealth(deps: CmsHealthDeps): Promise<CmsHealthReport> {
  const env = deps.env ?? process.env;
  const nowFn = deps.now ?? (() => Date.now());
  const timeoutMs = deps.timeoutMs ?? CMS_HEALTH_TIMEOUT_MS;

  const sqlitePromise = runWithTimeout(deps.checkSqlite, timeoutMs, nowFn);
  const s3Promise: Promise<HealthCheckResult> =
    deps.checkS3 && env['S3_BUCKET']?.trim()
      ? runWithTimeout(deps.checkS3, timeoutMs, nowFn)
      : Promise.resolve({ status: 'disabled', durationMs: 0 });

  const mailConfigured = Boolean(env['SMTP_HOST']?.trim() || env['RESEND_API_KEY']?.trim());
  const mailResult: HealthCheckResult = {
    status: mailConfigured ? 'ok' : 'disabled',
    durationMs: 0,
  };

  const [sqlite, s3] = await Promise.all([sqlitePromise, s3Promise]);
  const components: Record<string, HealthCheckResult> = {
    sqlite,
    s3,
    mail: mailResult,
  };

  const status = classifyStatus(components);
  return {
    ok: status !== 'down',
    status,
    now: new Date(nowFn()).toISOString(),
    components,
  };
}
