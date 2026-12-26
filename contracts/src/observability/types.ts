/**
 * Канонические типы и валидаторы наблюдаемости Web Holy Grail (ADR-009).
 *
 * @remarks
 * Модуль не зависит от `node:*`, поэтому одинаково работает в браузере,
 * Edge middleware, Next.js SSR и Payload CMS.
 */

export type LogStream = 'client-ux' | 'client-ssr' | 'cms';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type LogFormat = 'json' | 'pretty';

export const LOG_LEVEL_ORDER: Readonly<Record<LogLevel, number>> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export const LOG_STREAMS: readonly LogStream[] = ['client-ux', 'client-ssr', 'cms'];

const STREAM_ENV_KEY: Readonly<Record<LogStream, string>> = {
  'client-ux': 'WHG_LOG_LEVEL_CLIENT_UX',
  'client-ssr': 'WHG_LOG_LEVEL_CLIENT_SSR',
  cms: 'WHG_LOG_LEVEL_CMS',
};

const REQUEST_ID_RE = /^[A-Za-z0-9._-]{8,128}$/;

/** Безопасная проверка входящего `x-request-id` (от nginx или клиента). */
export function isValidRequestId(value: string | null | undefined): value is string {
  return typeof value === 'string' && REQUEST_ID_RE.test(value);
}

/** Разбирает строковый уровень лога; неизвестное значение возвращает `null`. */
export function parseLogLevel(value: string | null | undefined): LogLevel | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  if (
    normalized === 'debug' ||
    normalized === 'info' ||
    normalized === 'warn' ||
    normalized === 'error'
  ) {
    return normalized;
  }
  return null;
}

/**
 * Вычисляет активный порог уровня для потока:
 * `WHG_LOG_LEVEL_<STREAM>` имеет приоритет над `WHG_LOG_LEVEL`, по умолчанию `'info'`.
 */
export function resolveStreamLogLevel(
  stream: LogStream,
  env?: Readonly<Record<string, string | undefined>> | null,
): LogLevel {
  if (!env) return 'info';
  const streamLevel = parseLogLevel(env[STREAM_ENV_KEY[stream]]);
  if (streamLevel) return streamLevel;
  const globalLevel = parseLogLevel(env['WHG_LOG_LEVEL']);
  return globalLevel ?? 'info';
}

export function resolveLogFormat(
  env?: Readonly<Record<string, string | undefined>> | null,
): LogFormat {
  const raw = env?.['WHG_LOG_FORMAT']?.trim().toLowerCase();
  return raw === 'pretty' ? 'pretty' : 'json';
}

export interface LogErrorPayload {
  readonly name: string;
  readonly message: string;
  readonly stack?: string | undefined;
  readonly digest?: string | undefined;
}

/** Каноническая JSON-запись структурированного лога (ADR-009). */
export interface LogRecord {
  readonly ts: string;
  readonly level: LogLevel;
  readonly stream: LogStream;
  readonly service: string;
  readonly site: string;
  readonly module: string;
  readonly component?: string | undefined;
  readonly event: string;
  readonly message: string;
  readonly correlation_id?: string | undefined;
  readonly route?: string | undefined;
  readonly status?: number | undefined;
  readonly durationMs?: number | undefined;
  readonly repeat_count?: number | undefined;
  readonly repeat_first_ts?: string | undefined;
  readonly repeat_last_ts?: string | undefined;
  readonly repeat_rate_s?: number | undefined;
  readonly error?: LogErrorPayload | undefined;
  readonly meta?: Readonly<Record<string, unknown>> | undefined;
}

/** Статус одного компонента в `/api/health`. */
export type HealthComponentStatus = 'ok' | 'timeout' | 'disabled' | `down: ${string}`;

export interface HealthCheckResult {
  readonly status: HealthComponentStatus;
  readonly durationMs: number;
}

export type OverallHealthStatus = 'ok' | 'degraded' | 'down';

/** Покомпонентный ответ `/api/health` (обратно совместим с `deploy.sh` / `deploy.yml`). */
export interface ComponentHealthReport {
  readonly ok: boolean;
  readonly status: OverallHealthStatus;
  readonly sha: string;
  readonly fullSha: string;
  readonly builtAt: string;
  readonly color: string;
  readonly hostname: string;
  readonly now: string;
  readonly components: Readonly<Record<string, HealthCheckResult>>;
}

export interface CmsHealthReport {
  readonly ok: boolean;
  readonly status: OverallHealthStatus;
  readonly now: string;
  readonly components: Readonly<Record<string, HealthCheckResult>>;
}

/** Событие клиентской телеметрии, принимаемое `POST /internal/telemetry`. */
export interface TelemetryEventInput {
  readonly level: LogLevel;
  readonly module: string;
  readonly component?: string | undefined;
  readonly event: string;
  readonly message: string;
  readonly route?: string | undefined;
  readonly status?: number | undefined;
  readonly durationMs?: number | undefined;
  readonly correlation_id?: string | undefined;
  readonly ts?: string | undefined;
  readonly meta?: Readonly<Record<string, unknown>> | undefined;
}

export type TelemetryBatchParseResult =
  | { readonly ok: true; readonly events: readonly TelemetryEventInput[] }
  | { readonly ok: false; readonly error: string };

export const TELEMETRY_MAX_EVENTS_PER_BATCH = 50;
export const TELEMETRY_MAX_BODY_BYTES = 32 * 1024;

const MAX_SHORT_STR = 96;
const MAX_MSG_STR = 512;
const MAX_ROUTE_STR = 256;
const MAX_META_KEYS = 20;

function trimStr(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

function finiteNumber(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return value;
}

/**
 * Жёсткая валидация и нормализация батча событий для `POST /internal/telemetry`.
 * Отклоняет пустой или переполненный пакет, обрезает строки и ограничивает `meta`.
 */
export function parseTelemetryBatch(raw: unknown): TelemetryBatchParseResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'expected JSON object with events array' };
  }
  const container = raw as Record<string, unknown>;
  const list = container['events'];
  if (!Array.isArray(list) || list.length === 0) {
    return { ok: false, error: 'events must be a non-empty array' };
  }
  if (list.length > TELEMETRY_MAX_EVENTS_PER_BATCH) {
    return { ok: false, error: `too many events (max ${TELEMETRY_MAX_EVENTS_PER_BATCH})` };
  }

  const events: TelemetryEventInput[] = [];
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: `events[${i}] must be an object` };
    }
    const rec = item as Record<string, unknown>;
    const level = parseLogLevel(typeof rec['level'] === 'string' ? rec['level'] : 'info');
    if (!level) {
      return { ok: false, error: `events[${i}].level is invalid` };
    }
    const eventName = trimStr(rec['event'], MAX_SHORT_STR);
    if (!eventName) {
      return { ok: false, error: `events[${i}].event is required` };
    }
    const moduleName = trimStr(rec['module'], MAX_SHORT_STR) ?? 'client-ux';
    const component = trimStr(rec['component'], MAX_SHORT_STR);
    const message = trimStr(rec['message'], MAX_MSG_STR) ?? eventName;
    const route = trimStr(rec['route'], MAX_ROUTE_STR);
    const status = finiteNumber(rec['status']);
    const durationMs = finiteNumber(rec['durationMs']);
    const rawCid = trimStr(rec['correlation_id'], 128);
    const correlationId = isValidRequestId(rawCid) ? rawCid : undefined;
    const ts = trimStr(rec['ts'], 40);

    let meta: Record<string, unknown> | undefined;
    const rawMeta = rec['meta'];
    if (rawMeta && typeof rawMeta === 'object' && !Array.isArray(rawMeta)) {
      const entries = Object.entries(rawMeta as Record<string, unknown>).slice(0, MAX_META_KEYS);
      if (entries.length > 0) {
        meta = {};
        for (const [k, v] of entries) {
          const safeKey = k.trim().slice(0, 64);
          if (!safeKey) continue;
          if (typeof v === 'string') meta[safeKey] = v.slice(0, 256);
          else if (typeof v === 'number' && Number.isFinite(v)) meta[safeKey] = v;
          else if (typeof v === 'boolean' || v === null) meta[safeKey] = v;
        }
      }
    }

    events.push({
      level,
      module: moduleName,
      component,
      event: eventName,
      message,
      route,
      status: status !== undefined ? Math.round(status) : undefined,
      durationMs: durationMs !== undefined ? Math.round(durationMs * 100) / 100 : undefined,
      correlation_id: correlationId,
      ts,
      meta,
    });
  }

  return { ok: true, events };
}

export type AlertSeverity = 'warn' | 'critical';

export interface AlertMatchCriteria {
  readonly stream?: LogStream | undefined;
  readonly streams?: readonly LogStream[] | undefined;
  readonly levels?: readonly LogLevel[] | undefined;
  readonly events?: readonly string[] | undefined;
  readonly eventPrefix?: string | undefined;
  readonly minStatus?: number | undefined;
  readonly minDurationMs?: number | undefined;
  readonly metricName?: string | undefined;
}

export interface AlertRule {
  readonly id: string;
  readonly name: string;
  readonly severity: AlertSeverity;
  readonly windowSeconds: number;
  readonly threshold: number;
  readonly cooldownSeconds: number;
  readonly enabled: boolean;
  readonly match: AlertMatchCriteria;
}

export interface AlertEvent {
  readonly ruleId: string;
  readonly ruleName: string;
  readonly severity: AlertSeverity;
  readonly stream: LogStream;
  readonly site: string;
  readonly count: number;
  readonly threshold: number;
  readonly windowSeconds: number;
  readonly triggeredAt: string;
  readonly sample: string;
}

/** Пять базовых правил алертинга Уровня 1 (ADR-009). */
export const DEFAULT_ALERT_RULES: readonly AlertRule[] = [
  {
    id: 'log-storm',
    name: 'Шторм записей в логах',
    severity: 'warn',
    windowSeconds: 60,
    threshold: 120,
    cooldownSeconds: 300,
    enabled: true,
    match: { levels: ['warn', 'error'] },
  },
  {
    id: 'error-spike',
    name: 'Всплеск серверных ошибок',
    severity: 'critical',
    windowSeconds: 60,
    threshold: 10,
    cooldownSeconds: 300,
    enabled: true,
    match: { streams: ['client-ssr', 'cms'], levels: ['error'] },
  },
  {
    id: 'http-5xx',
    name: 'Всплеск HTTP 5xx',
    severity: 'critical',
    windowSeconds: 60,
    threshold: 5,
    cooldownSeconds: 300,
    enabled: true,
    match: { minStatus: 500 },
  },
  {
    id: 'slow-ttfb',
    name: 'Деградация TTFB / медленный SSR',
    severity: 'warn',
    windowSeconds: 300,
    threshold: 10,
    cooldownSeconds: 600,
    enabled: true,
    match: {
      events: ['ssr_slow_render', 'cms_slow_response', 'navigation_slow_resolve', 'cwv_ttfb'],
      minDurationMs: 1500,
    },
  },
  {
    id: 'ux-crash-spike',
    name: 'Всплеск падений клиентского UX',
    severity: 'critical',
    windowSeconds: 120,
    threshold: 5,
    cooldownSeconds: 300,
    enabled: true,
    match: { stream: 'client-ux', levels: ['error'] },
  },
];
