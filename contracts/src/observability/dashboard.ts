import {
  isValidRequestId,
  parseLogLevel,
  type CmsHealthReport,
  type LogLevel,
  type LogStream,
} from './types';

/**
 * Контракты встроенного дашборда наблюдаемости `/admin/observability` (ADR-009).
 *
 * @remarks
 * Модуль без `node:*` зависимостей: используется одновременно в `cms`, `client`
 * и React-компонентах админки.
 */

export const OBSERVABILITY_RANGES = ['24h', '7d', '30d', '90d', '365d'] as const;

export type ObservabilityRange = (typeof OBSERVABILITY_RANGES)[number];

const RANGE_MS: Readonly<Record<ObservabilityRange, number>> = {
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
  '90d': 90 * 24 * 60 * 60 * 1000,
  '365d': 365 * 24 * 60 * 60 * 1000,
};

export function parseObservabilityRange(
  value: string | null | undefined,
  fallback: ObservabilityRange = '7d',
): ObservabilityRange {
  if (!value) return fallback;
  const normalized = value.trim().toLowerCase();
  if ((OBSERVABILITY_RANGES as readonly string[]).includes(normalized)) {
    return normalized as ObservabilityRange;
  }
  return fallback;
}

export function rangeToMs(range: ObservabilityRange): number {
  return RANGE_MS[range];
}

export function rangeToDays(range: ObservabilityRange): number {
  return Math.max(1, Math.round(RANGE_MS[range] / (24 * 60 * 60 * 1000)));
}

export interface TelemetryRetentionConfig {
  readonly rawRetentionDays: number;
  readonly dailyRetentionDays: number;
  readonly maxDbMb: number;
  readonly victorialogsUrl: string;
  readonly umamiUrl: string;
}

export type TelemetryRetentionPatch = Partial<TelemetryRetentionConfig>;

export const DEFAULT_TELEMETRY_RETENTION_CONFIG: TelemetryRetentionConfig = {
  rawRetentionDays: 30,
  dailyRetentionDays: 365,
  maxDbMb: 200,
  victorialogsUrl: '',
  umamiUrl: '',
};

export const TELEMETRY_RETENTION_LIMITS = {
  rawRetentionDays: { min: 1, max: 730 },
  dailyRetentionDays: { min: 7, max: 1825 },
  maxDbMb: { min: 10, max: 2048 },
  urlMaxLength: 256,
} as const;

export type TelemetryRetentionPatchResult =
  | { readonly ok: true; readonly patch: TelemetryRetentionPatch }
  | { readonly ok: false; readonly error: string };

function parseBoundedInt(
  value: unknown,
  field: string,
  min: number,
  max: number,
): { ok: true; value: number } | { ok: false; error: string } {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    return { ok: false, error: `${field} must be an integer` };
  }
  if (value < min || value > max) {
    return { ok: false, error: `${field} must be between ${min} and ${max}` };
  }
  return { ok: true, value };
}

function parseOptionalHttpUrl(
  value: unknown,
  field: string,
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== 'string') {
    return { ok: false, error: `${field} must be a string` };
  }
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, value: '' };
  if (trimmed.length > TELEMETRY_RETENTION_LIMITS.urlMaxLength) {
    return { ok: false, error: `${field} is too long` };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: `${field} must use http or https` };
    }
    return { ok: true, value: trimmed.replace(/\/+$/, '') };
  } catch {
    return { ok: false, error: `${field} is not a valid URL` };
  }
}

export function validateTelemetryRetentionPatch(raw: unknown): TelemetryRetentionPatchResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'expected JSON object' };
  }
  const input = raw as Record<string, unknown>;
  const patch: {
    rawRetentionDays?: number;
    dailyRetentionDays?: number;
    maxDbMb?: number;
    victorialogsUrl?: string;
    umamiUrl?: string;
  } = {};

  if ('rawRetentionDays' in input) {
    const res = parseBoundedInt(
      input['rawRetentionDays'],
      'rawRetentionDays',
      TELEMETRY_RETENTION_LIMITS.rawRetentionDays.min,
      TELEMETRY_RETENTION_LIMITS.rawRetentionDays.max,
    );
    if (!res.ok) return res;
    patch.rawRetentionDays = res.value;
  }

  if ('dailyRetentionDays' in input) {
    const res = parseBoundedInt(
      input['dailyRetentionDays'],
      'dailyRetentionDays',
      TELEMETRY_RETENTION_LIMITS.dailyRetentionDays.min,
      TELEMETRY_RETENTION_LIMITS.dailyRetentionDays.max,
    );
    if (!res.ok) return res;
    patch.dailyRetentionDays = res.value;
  }

  if ('maxDbMb' in input) {
    const res = parseBoundedInt(
      input['maxDbMb'],
      'maxDbMb',
      TELEMETRY_RETENTION_LIMITS.maxDbMb.min,
      TELEMETRY_RETENTION_LIMITS.maxDbMb.max,
    );
    if (!res.ok) return res;
    patch.maxDbMb = res.value;
  }

  if ('victorialogsUrl' in input) {
    const res = parseOptionalHttpUrl(input['victorialogsUrl'], 'victorialogsUrl');
    if (!res.ok) return res;
    patch.victorialogsUrl = res.value;
  }

  if ('umamiUrl' in input) {
    const res = parseOptionalHttpUrl(input['umamiUrl'], 'umamiUrl');
    if (!res.ok) return res;
    patch.umamiUrl = res.value;
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, error: 'no recognized config fields provided' };
  }

  return { ok: true, patch };
}

export type WebVitalRating = 'good' | 'needs-improvement' | 'poor';

const CWV_THRESHOLDS: Readonly<Record<string, readonly [number, number]>> = {
  LCP: [2500, 4000],
  INP: [200, 500],
  CLS: [0.1, 0.25],
  TTFB: [800, 1800],
  FCP: [1800, 3000],
  ROUTE: [300, 1000],
};

export function classifyWebVital(metric: string, value: number): WebVitalRating {
  const bounds = CWV_THRESHOLDS[metric.toUpperCase()];
  if (!bounds) return 'good';
  if (value <= bounds[0]) return 'good';
  if (value <= bounds[1]) return 'needs-improvement';
  return 'poor';
}

export interface ObservabilityIngestRecord {
  readonly ts?: string | undefined;
  readonly stream: LogStream;
  readonly level: LogLevel;
  readonly module: string;
  readonly component?: string | undefined;
  readonly event: string;
  readonly message: string;
  readonly route?: string | undefined;
  readonly status?: number | undefined;
  readonly durationMs?: number | undefined;
  readonly correlation_id?: string | undefined;
  readonly repeat_count?: number | undefined;
  readonly meta?: Readonly<Record<string, unknown>> | undefined;
}

export const OBSERVABILITY_INGEST_MAX_RECORDS = 100;
export const OBSERVABILITY_INGEST_MAX_BYTES = 128 * 1024;

export type ObservabilityIngestParseResult =
  | { readonly ok: true; readonly records: readonly ObservabilityIngestRecord[] }
  | { readonly ok: false; readonly error: string };

function isLogStream(value: unknown): value is LogStream {
  return value === 'client-ux' || value === 'client-ssr' || value === 'cms';
}

function trimShort(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const t = value.trim();
  if (!t) return undefined;
  return t.length > maxLen ? t.slice(0, maxLen) : t;
}

function finiteNum(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return value;
}

export function parseObservabilityIngestBatch(raw: unknown): ObservabilityIngestParseResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'expected JSON object with records array' };
  }
  const list = (raw as Record<string, unknown>)['records'];
  if (!Array.isArray(list) || list.length === 0) {
    return { ok: false, error: 'records must be a non-empty array' };
  }
  if (list.length > OBSERVABILITY_INGEST_MAX_RECORDS) {
    return { ok: false, error: `too many records (max ${OBSERVABILITY_INGEST_MAX_RECORDS})` };
  }

  const records: ObservabilityIngestRecord[] = [];
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: `records[${i}] must be an object` };
    }
    const rec = item as Record<string, unknown>;
    if (!isLogStream(rec['stream'])) {
      return { ok: false, error: `records[${i}].stream is invalid` };
    }
    const level = parseLogLevel(typeof rec['level'] === 'string' ? rec['level'] : '');
    if (!level) {
      return { ok: false, error: `records[${i}].level is invalid` };
    }
    const event = trimShort(rec['event'], 96);
    if (!event) {
      return { ok: false, error: `records[${i}].event is required` };
    }
    const moduleName = trimShort(rec['module'], 96) ?? rec['stream'];
    const component = trimShort(rec['component'], 96);
    const message = trimShort(rec['message'], 512) ?? event;
    const route = trimShort(rec['route'], 256);
    const status = finiteNum(rec['status']);
    const durationMs = finiteNum(rec['durationMs']);
    const repeatCount = finiteNum(rec['repeat_count']);
    const rawCid = trimShort(rec['correlation_id'], 128);
    const correlationId = isValidRequestId(rawCid) ? rawCid : undefined;
    const ts = trimShort(rec['ts'], 40);

    let meta: Record<string, unknown> | undefined;
    const rawMeta = rec['meta'];
    if (rawMeta && typeof rawMeta === 'object' && !Array.isArray(rawMeta)) {
      const entries = Object.entries(rawMeta as Record<string, unknown>).slice(0, 20);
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

    records.push({
      ts,
      stream: rec['stream'],
      level,
      module: moduleName,
      component,
      event,
      message,
      route,
      status: status !== undefined ? Math.round(status) : undefined,
      durationMs: durationMs !== undefined ? Math.round(durationMs * 100) / 100 : undefined,
      correlation_id: correlationId,
      repeat_count:
        repeatCount !== undefined && repeatCount >= 1 ? Math.round(repeatCount) : undefined,
      meta,
    });
  }

  return { ok: true, records };
}

export interface WebVitalMetricSummary {
  readonly name: string;
  readonly count: number;
  readonly p50: number;
  readonly p95: number;
  readonly max: number;
  readonly unit: 'ms' | 'score';
  readonly rating: WebVitalRating;
}

export interface SlowRouteSummary {
  readonly route: string;
  readonly count: number;
  readonly p95Ms: number;
  readonly maxMs: number;
}

export interface FunnelCounter {
  readonly event: string;
  readonly label: string;
  readonly total: number;
  readonly ok: number;
  readonly fail: number;
}

export interface EmptySearchEntry {
  readonly query: string;
  readonly count: number;
  readonly lastSeen: string;
}

export interface DailySeriesPoint {
  readonly day: string;
  readonly total: number;
  readonly errors: number;
  readonly warns: number;
  readonly ux: number;
  readonly ssr: number;
  readonly cms: number;
}

export interface TelemetryStorageStats {
  readonly dbBytes: number;
  readonly maxDbMb: number;
  readonly rawCount: number;
  readonly dailyCount: number;
  readonly oldestRawTs: string | null;
  readonly oldestDailyDay: string | null;
}

export interface ObservabilityEventRow {
  readonly id: number;
  readonly ts: string;
  readonly stream: LogStream;
  readonly level: LogLevel;
  readonly module: string;
  readonly component: string | null;
  readonly event: string;
  readonly message: string;
  readonly route: string | null;
  readonly status: number | null;
  readonly durationMs: number | null;
  readonly correlationId: string | null;
  readonly repeatCount: number;
  readonly meta: Readonly<Record<string, unknown>> | null;
}

export interface ObservabilitySummaryResponse {
  readonly range: ObservabilityRange;
  readonly generatedAt: string;
  readonly health: CmsHealthReport;
  readonly storage: TelemetryStorageStats;
  readonly totals: {
    readonly events: number;
    readonly errors: number;
    readonly warns: number;
    readonly byStream: Readonly<Record<LogStream, number>>;
  };
  readonly webVitals: readonly WebVitalMetricSummary[];
  readonly slowRoutes: readonly SlowRouteSummary[];
  readonly funnel: readonly FunnelCounter[];
  readonly emptySearches: readonly EmptySearchEntry[];
  readonly dailySeries: readonly DailySeriesPoint[];
  readonly config: TelemetryRetentionConfig;
}

export interface ObservabilityEventsResponse {
  readonly range: ObservabilityRange;
  readonly total: number;
  readonly limit: number;
  readonly events: readonly ObservabilityEventRow[];
}

export interface TelemetryPruneReport {
  readonly deletedRawByAge: number;
  readonly deletedDailyByAge: number;
  readonly deletedRawBySize: number;
  readonly dbBytesBefore: number;
  readonly dbBytesAfter: number;
}
