import { existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';

import Database from 'libsql';

import {
  DEFAULT_TELEMETRY_RETENTION_CONFIG,
  classifyWebVital,
  collectEnvSecrets,
  rangeToDays,
  rangeToMs,
  sanitizeLogRoute,
  scrubLogText,
  scrubLogValue,
  type CmsHealthReport,
  type DailySeriesPoint,
  type EmptySearchEntry,
  type FunnelCounter,
  type LogLevel,
  type LogStream,
  type ObservabilityEventRow,
  type ObservabilityEventsResponse,
  type ObservabilityIngestRecord,
  type ObservabilityRange,
  type ObservabilitySummaryResponse,
  type SlowRouteSummary,
  type TelemetryPruneReport,
  type TelemetryRetentionConfig,
  type TelemetryRetentionPatch,
  type WebVitalMetricSummary,
} from 'contracts';

import { SQLITE_BUSY_TIMEOUT_MS } from '../db/sqlite-options';

/**
 * Хранилище встроенного дашборда наблюдаемости на отдельной SQLite WAL (`*.telemetry.db`).
 *
 * @remarks
 * Полностью отделено от основной базы контента `site.db`: не требует миграций Payload,
 * не создаёт конкуренции `SQLITE_BUSY` при записи заявок/заказов и не раздувает бэкапы.
 * Держит два слоя:
 * - `telemetry_events` — сырые события и ошибки (ротируются по `rawRetentionDays` и `maxDbMb`);
 * - `telemetry_daily` — лёгкие суточные агрегаты (живут `dailyRetentionDays`, до 1–5 лет).
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const AUTO_PRUNE_EVERY_WRITES = 500;
const AUTO_PRUNE_INTERVAL_MS = 60 * 60 * 1000;
const SIZE_PRUNE_BATCH = 500;
const SIZE_PRUNE_MAX_PASSES = 60;
const META_JSON_MAX_BYTES = 4096;
const INIT_RETRY_COOLDOWN_MS = 30_000;

const FUNNEL_DEFS: readonly { readonly event: string; readonly label: string }[] = [
  { event: 'form_submit', label: 'Отправка форм' },
  { event: 'cart_add', label: 'Добавление в корзину' },
  { event: 'checkout_submit', label: 'Оформление заказа' },
  { event: 'invoice_confirm_paid', label: 'Подтверждение оплаты счёта' },
  { event: 'access_redeem', label: 'Активация кода доступа' },
  { event: 'catalog_search', label: 'Поиск по каталогу' },
];

const CWV_EVENTS: readonly {
  readonly event: string;
  readonly name: string;
  readonly unit: 'ms' | 'score';
  readonly fromMetaKey?: string;
}[] = [
  { event: 'cwv_lcp', name: 'LCP', unit: 'ms' },
  { event: 'cwv_inp', name: 'INP', unit: 'ms' },
  { event: 'cwv_cls', name: 'CLS', unit: 'score', fromMetaKey: 'value' },
  { event: 'cwv_ttfb', name: 'TTFB', unit: 'ms' },
  { event: 'cwv_fcp', name: 'FCP', unit: 'ms' },
  { event: 'route_change', name: 'ROUTE', unit: 'ms' },
];

export function resolveTelemetryDbPath(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const explicit = env['WHG_TELEMETRY_DB_PATH']?.trim();
  if (explicit) return explicit;

  const rawUri = (env['DATABASE_URI'] ?? 'file:./data/site.db').trim();
  if (!/^file:/i.test(rawUri) && /^[a-z][a-z0-9+.-]*:\/\//i.test(rawUri)) {
    return path.resolve('./data/telemetry.db');
  }
  let withoutScheme = rawUri.replace(/^file:/i, '');
  if (/^\/\/\/[A-Za-z]:\//.test(withoutScheme)) {
    withoutScheme = withoutScheme.slice(3);
  } else if (withoutScheme.startsWith('///')) {
    withoutScheme = withoutScheme.slice(2);
  }
  const clean = withoutScheme.split('?')[0]?.trim() ?? '';
  if (!clean || clean === ':memory:') return ':memory:';

  const abs = path.resolve(clean);
  const dir = path.dirname(abs);
  const ext = path.extname(abs);
  const stem = path.basename(abs, ext || undefined) || 'site';
  return path.join(dir, `${stem}.telemetry.db`);
}

function sanitizeExternalHttpUrl(raw: string | undefined): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed || trimmed.length > 256) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return trimmed.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function serializeMetaWithinLimit(meta: Readonly<Record<string, unknown>>): string {
  const full = JSON.stringify(meta);
  if (Buffer.byteLength(full, 'utf8') <= META_JSON_MAX_BYTES) return full;

  const trimmed: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    const candidate = { ...trimmed, [k]: v };
    if (Buffer.byteLength(JSON.stringify(candidate), 'utf8') > META_JSON_MAX_BYTES - 32) {
      trimmed['_truncated'] = true;
      break;
    }
    trimmed[k] = v;
  }
  const res = JSON.stringify(trimmed);
  return Buffer.byteLength(res, 'utf8') <= META_JSON_MAX_BYTES ? res : '{"_truncated":true}';
}

function isoDay(tsMs: number): string {
  return new Date(tsMs).toISOString().slice(0, 10);
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx] ?? 0;
}

function roundMetric(value: number, unit: 'ms' | 'score'): number {
  if (unit === 'score') return Math.round(value * 1000) / 1000;
  return Math.round(value);
}

function parseTimestampMs(raw: string | undefined, fallbackMs: number): number {
  if (!raw) return fallbackMs;
  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) return fallbackMs;
  // Защита от битых часов клиента/далёкого будущего или прошлого > 5 лет.
  if (Math.abs(parsed - fallbackMs) > 5 * 365 * DAY_MS) return fallbackMs;
  return parsed;
}

function isRecordSuccess(rec: ObservabilityIngestRecord): boolean {
  if (rec.level === 'error' || rec.level === 'warn') return false;
  if (typeof rec.status === 'number' && rec.status >= 400) return false;
  if (rec.meta && rec.meta['ok'] === false) return false;
  return true;
}

export interface TelemetryEventsQuery {
  readonly range: ObservabilityRange;
  readonly stream?: LogStream | 'all' | undefined;
  readonly level?: LogLevel | 'all' | undefined;
  readonly q?: string | undefined;
  readonly limit?: number | undefined;
}

export interface TelemetryStoreOptions {
  readonly dbPath?: string | undefined;
  readonly now?: (() => number) | undefined;
  readonly extraSecrets?: readonly string[] | undefined;
}

export class TelemetryStore {
  private readonly db: InstanceType<typeof Database>;
  private readonly dbPath: string;
  private readonly nowFn: () => number;
  private readonly extraSecrets: readonly string[];
  private writesSincePrune = 0;
  private lastPruneAt: number;
  private pruneScheduled = false;
  private closed = false;

  constructor(options: TelemetryStoreOptions = {}) {
    this.dbPath = options.dbPath ?? resolveTelemetryDbPath();
    this.nowFn = options.now ?? (() => Date.now());
    this.extraSecrets = options.extraSecrets ?? [];
    this.lastPruneAt = this.nowFn();

    if (this.dbPath !== ':memory:') {
      mkdirSync(path.dirname(path.resolve(this.dbPath)), { recursive: true });
    }

    this.db = new Database(this.dbPath);
    this.initSchema();
  }

  private initSchema(): void {
    // auto_vacuum обязан задаваться ДО инициализации первой страницы (journal_mode = WAL).
    this.db.pragma('auto_vacuum = INCREMENTAL');
    this.db.pragma(`busy_timeout = ${SQLITE_BUSY_TIMEOUT_MS}`);
    if (this.dbPath !== ':memory:') {
      this.db.pragma('journal_mode = WAL');
      this.db.pragma('synchronous = NORMAL');
    }

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS telemetry_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts_ms INTEGER NOT NULL,
        ts TEXT NOT NULL,
        stream TEXT NOT NULL,
        level TEXT NOT NULL,
        module TEXT NOT NULL,
        component TEXT,
        event TEXT NOT NULL,
        message TEXT NOT NULL,
        route TEXT,
        status INTEGER,
        duration_ms REAL,
        correlation_id TEXT,
        repeat_count INTEGER NOT NULL DEFAULT 1,
        meta_json TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_te_ts ON telemetry_events (ts_ms DESC);
      CREATE INDEX IF NOT EXISTS idx_te_stream_level_ts ON telemetry_events (stream, level, ts_ms DESC);
      CREATE INDEX IF NOT EXISTS idx_te_event_ts ON telemetry_events (event, ts_ms DESC);

      CREATE TABLE IF NOT EXISTS telemetry_daily (
        day TEXT NOT NULL,
        stream TEXT NOT NULL,
        level TEXT NOT NULL,
        event TEXT NOT NULL,
        route TEXT NOT NULL DEFAULT '',
        count INTEGER NOT NULL DEFAULT 0,
        ok_count INTEGER NOT NULL DEFAULT 0,
        fail_count INTEGER NOT NULL DEFAULT 0,
        sum_duration_ms REAL NOT NULL DEFAULT 0,
        max_duration_ms REAL NOT NULL DEFAULT 0,
        PRIMARY KEY (day, stream, level, event, route)
      );
      CREATE INDEX IF NOT EXISTS idx_td_day ON telemetry_daily (day);

      CREATE TABLE IF NOT EXISTS telemetry_config (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
  }

  recordMany(records: readonly ObservabilityIngestRecord[]): number {
    if (this.closed || records.length === 0) return 0;

    const insertEvent = this.db.prepare(`
      INSERT INTO telemetry_events (
        ts_ms, ts, stream, level, module, component, event, message,
        route, status, duration_ms, correlation_id, repeat_count, meta_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const upsertDaily = this.db.prepare(`
      INSERT INTO telemetry_daily (
        day, stream, level, event, route, count, ok_count, fail_count, sum_duration_ms, max_duration_ms
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(day, stream, level, event, route) DO UPDATE SET
        count = count + excluded.count,
        ok_count = ok_count + excluded.ok_count,
        fail_count = fail_count + excluded.fail_count,
        sum_duration_ms = sum_duration_ms + excluded.sum_duration_ms,
        max_duration_ms = MAX(max_duration_ms, excluded.max_duration_ms)
    `);

    const nowMs = this.nowFn();

    const writeTx = this.db.transaction((items: readonly ObservabilityIngestRecord[]) => {
      for (const rec of items) {
        const tsMs = parseTimestampMs(rec.ts, nowMs);
        const tsIso = new Date(tsMs).toISOString();
        const day = isoDay(tsMs);
        const safeMessage = scrubLogText(rec.message, this.extraSecrets).slice(0, 512);
        const safeRoute = rec.route ? sanitizeLogRoute(rec.route) : null;
        const safeMeta = rec.meta
          ? (scrubLogValue(rec.meta, this.extraSecrets) as Record<string, unknown>)
          : null;
        const metaJson = safeMeta ? serializeMetaWithinLimit(safeMeta) : null;
        const repeatCount = rec.repeat_count && rec.repeat_count > 1 ? rec.repeat_count : 1;
        const dur =
          typeof rec.durationMs === 'number' && Number.isFinite(rec.durationMs)
            ? rec.durationMs
            : null;
        const ok = isRecordSuccess(rec);

        insertEvent.run(
          tsMs,
          tsIso,
          rec.stream,
          rec.level,
          rec.module,
          rec.component ?? null,
          rec.event,
          safeMessage,
          safeRoute,
          typeof rec.status === 'number' ? rec.status : null,
          dur,
          rec.correlation_id ?? null,
          repeatCount,
          metaJson,
        );

        upsertDaily.run(
          day,
          rec.stream,
          rec.level,
          rec.event,
          safeRoute ?? '',
          repeatCount,
          ok ? repeatCount : 0,
          ok ? 0 : repeatCount,
          dur !== null ? dur * repeatCount : 0,
          dur ?? 0,
        );
      }
    });

    writeTx(records);

    this.writesSincePrune += records.length;
    if (
      !this.pruneScheduled &&
      (this.writesSincePrune >= AUTO_PRUNE_EVERY_WRITES ||
        nowMs - this.lastPruneAt >= AUTO_PRUNE_INTERVAL_MS)
    ) {
      this.writesSincePrune = 0;
      this.pruneScheduled = true;
      setImmediate(() => {
        this.pruneScheduled = false;
        if (!this.closed) {
          try {
            this.prune();
          } catch {
            /* background prune error must not crash process */
          }
        }
      });
    }

    return records.length;
  }

  getConfig(): TelemetryRetentionConfig {
    if (this.closed) return { ...DEFAULT_TELEMETRY_RETENTION_CONFIG };
    const rows = this.db.prepare('SELECT key, value FROM telemetry_config').all() as Array<{
      key: string;
      value: string;
    }>;
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const readInt = (key: string, fallback: number): number => {
      const raw = map.get(key);
      if (!raw) return fallback;
      const n = Number(raw);
      return Number.isInteger(n) && n > 0 ? n : fallback;
    };
    return {
      rawRetentionDays: readInt(
        'rawRetentionDays',
        DEFAULT_TELEMETRY_RETENTION_CONFIG.rawRetentionDays,
      ),
      dailyRetentionDays: readInt(
        'dailyRetentionDays',
        DEFAULT_TELEMETRY_RETENTION_CONFIG.dailyRetentionDays,
      ),
      maxDbMb: readInt('maxDbMb', DEFAULT_TELEMETRY_RETENTION_CONFIG.maxDbMb),
      victorialogsUrl: sanitizeExternalHttpUrl(map.get('victorialogsUrl')),
      umamiUrl: sanitizeExternalHttpUrl(map.get('umamiUrl')),
    };
  }

  updateConfig(patch: TelemetryRetentionPatch): TelemetryRetentionConfig {
    if (this.closed) return { ...DEFAULT_TELEMETRY_RETENTION_CONFIG };
    const upsert = this.db.prepare(`
      INSERT INTO telemetry_config (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `);

    const tx = this.db.transaction(() => {
      if (patch.rawRetentionDays !== undefined) {
        upsert.run('rawRetentionDays', String(patch.rawRetentionDays));
      }
      if (patch.dailyRetentionDays !== undefined) {
        upsert.run('dailyRetentionDays', String(patch.dailyRetentionDays));
      }
      if (patch.maxDbMb !== undefined) {
        upsert.run('maxDbMb', String(patch.maxDbMb));
      }
      if (patch.victorialogsUrl !== undefined) {
        upsert.run('victorialogsUrl', patch.victorialogsUrl);
      }
      if (patch.umamiUrl !== undefined) {
        upsert.run('umamiUrl', patch.umamiUrl);
      }
    });
    tx();
    return this.getConfig();
  }

  measureDbBytes(): number {
    if (this.closed) return 0;
    if (this.dbPath !== ':memory:') {
      let bytes = 0;
      for (const suffix of ['', '-wal', '-shm']) {
        const p = `${this.dbPath}${suffix}`;
        if (existsSync(p)) {
          try {
            bytes += statSync(p).size;
          } catch {
            /* ignore stat race */
          }
        }
      }
      if (bytes > 0) return bytes;
    }
    const pageCountRow = this.db.pragma('page_count') as Array<{ page_count?: number }>;
    const pageSizeRow = this.db.pragma('page_size') as Array<{ page_size?: number }>;
    const pages = Number(pageCountRow[0]?.page_count ?? 0);
    const pageSize = Number(pageSizeRow[0]?.page_size ?? 4096);
    return pages * pageSize;
  }

  prune(nowMs: number = this.nowFn(), maxBytesOverride?: number): TelemetryPruneReport {
    this.lastPruneAt = nowMs;
    const cfg = this.getConfig();
    const dbBytesBefore = this.measureDbBytes();

    const rawCutoffMs = nowMs - cfg.rawRetentionDays * DAY_MS;
    const dailyCutoffDay = isoDay(nowMs - cfg.dailyRetentionDays * DAY_MS);

    const rawRes = this.db.prepare('DELETE FROM telemetry_events WHERE ts_ms < ?').run(rawCutoffMs);
    const dailyRes = this.db
      .prepare('DELETE FROM telemetry_daily WHERE day < ?')
      .run(dailyCutoffDay);

    const deletedRawByAge = Number(rawRes.changes ?? 0);
    const deletedDailyByAge = Number(dailyRes.changes ?? 0);
    let deletedRawBySize = 0;

    const maxBytes = maxBytesOverride ?? cfg.maxDbMb * 1024 * 1024;
    if (this.measureDbBytes() > maxBytes) {
      const deleteOldest = this.db.prepare(`
        DELETE FROM telemetry_events
        WHERE id IN (SELECT id FROM telemetry_events ORDER BY ts_ms ASC, id ASC LIMIT ?)
      `);
      for (let pass = 0; pass < SIZE_PRUNE_MAX_PASSES; pass += 1) {
        const res = deleteOldest.run(SIZE_PRUNE_BATCH);
        const removed = Number(res.changes ?? 0);
        if (removed === 0) break;
        deletedRawBySize += removed;
        this.db.pragma('incremental_vacuum');
        if (this.dbPath !== ':memory:') {
          this.db.pragma('wal_checkpoint(TRUNCATE)');
        }
        if (this.measureDbBytes() <= maxBytes) break;
      }
      if (deletedRawBySize > 0 && this.measureDbBytes() > maxBytes) {
        this.db.exec('VACUUM');
      }
    } else if (deletedRawByAge > 0 || deletedDailyByAge > 0) {
      this.db.pragma('incremental_vacuum');
    }

    const dbBytesAfter = this.measureDbBytes();
    return {
      deletedRawByAge,
      deletedDailyByAge,
      deletedRawBySize,
      dbBytesBefore,
      dbBytesAfter,
    };
  }

  getSummary(range: ObservabilityRange, health: CmsHealthReport): ObservabilitySummaryResponse {
    const nowMs = this.nowFn();
    const cutoffMs = nowMs - rangeToMs(range);
    const days = rangeToDays(range);
    const cutoffDay = isoDay(nowMs - (days - 1) * DAY_MS);
    const cfg = this.getConfig();

    const byStream: Record<LogStream, number> = { 'client-ux': 0, 'client-ssr': 0, cms: 0 };
    let totalEvents = 0;
    let totalErrors = 0;
    let totalWarns = 0;

    if (range === '24h') {
      const streamRows = this.db
        .prepare(
          `SELECT stream, level, SUM(repeat_count) AS cnt
           FROM telemetry_events WHERE ts_ms >= ?
           GROUP BY stream, level`,
        )
        .all(cutoffMs) as Array<{ stream: LogStream; level: LogLevel; cnt: number }>;
      for (const r of streamRows) {
        const cnt = Number(r.cnt ?? 0);
        totalEvents += cnt;
        if (r.stream in byStream) byStream[r.stream] += cnt;
        if (r.level === 'error') totalErrors += cnt;
        if (r.level === 'warn') totalWarns += cnt;
      }
    } else {
      const streamRows = this.db
        .prepare(
          `SELECT stream, level, SUM(count) AS cnt
           FROM telemetry_daily WHERE day >= ?
           GROUP BY stream, level`,
        )
        .all(cutoffDay) as Array<{ stream: LogStream; level: LogLevel; cnt: number }>;
      for (const r of streamRows) {
        const cnt = Number(r.cnt ?? 0);
        totalEvents += cnt;
        if (r.stream in byStream) byStream[r.stream] += cnt;
        if (r.level === 'error') totalErrors += cnt;
        if (r.level === 'warn') totalWarns += cnt;
      }
    }

    const dailyRows = this.db
      .prepare(
        `SELECT day, stream, level, SUM(count) AS cnt
         FROM telemetry_daily WHERE day >= ?
         GROUP BY day, stream, level
         ORDER BY day ASC`,
      )
      .all(cutoffDay) as Array<{ day: string; stream: LogStream; level: LogLevel; cnt: number }>;

    const dayMap = new Map<
      string,
      { total: number; errors: number; warns: number; ux: number; ssr: number; cms: number }
    >();
    for (const r of dailyRows) {
      const entry = dayMap.get(r.day) ?? {
        total: 0,
        errors: 0,
        warns: 0,
        ux: 0,
        ssr: 0,
        cms: 0,
      };
      const cnt = Number(r.cnt ?? 0);
      entry.total += cnt;
      if (r.level === 'error') entry.errors += cnt;
      if (r.level === 'warn') entry.warns += cnt;
      if (r.stream === 'client-ux') entry.ux += cnt;
      else if (r.stream === 'client-ssr') entry.ssr += cnt;
      else if (r.stream === 'cms') entry.cms += cnt;
      dayMap.set(r.day, entry);
    }

    const dailySeries: DailySeriesPoint[] = Array.from(dayMap.entries()).map(([day, v]) => ({
      day,
      ...v,
    }));

    const webVitals = this.computeWebVitals(cutoffMs, cutoffDay);
    const slowRoutes = this.computeSlowRoutes(cutoffMs);
    const funnel = this.computeFunnel(range, cutoffMs, cutoffDay);
    const emptySearches = this.computeEmptySearches(cutoffMs);

    const rawStats = this.db
      .prepare('SELECT COUNT(*) AS cnt, MIN(ts) AS oldest FROM telemetry_events')
      .get() as { cnt?: number; oldest?: string | null } | undefined;
    const dailyStats = this.db
      .prepare('SELECT COUNT(*) AS cnt, MIN(day) AS oldest FROM telemetry_daily')
      .get() as { cnt?: number; oldest?: string | null } | undefined;

    return {
      range,
      generatedAt: new Date(nowMs).toISOString(),
      health,
      storage: {
        dbBytes: this.measureDbBytes(),
        maxDbMb: cfg.maxDbMb,
        rawCount: Number(rawStats?.cnt ?? 0),
        dailyCount: Number(dailyStats?.cnt ?? 0),
        oldestRawTs: rawStats?.oldest ?? null,
        oldestDailyDay: dailyStats?.oldest ?? null,
      },
      totals: {
        events: totalEvents,
        errors: totalErrors,
        warns: totalWarns,
        byStream,
      },
      webVitals,
      slowRoutes,
      funnel,
      emptySearches,
      dailySeries,
      config: cfg,
    };
  }

  private computeWebVitals(cutoffMs: number, cutoffDay: string): WebVitalMetricSummary[] {
    const rawRows = this.db
      .prepare(
        `SELECT event, duration_ms, meta_json
         FROM telemetry_events
         WHERE ts_ms >= ? AND event IN ('cwv_lcp','cwv_inp','cwv_cls','cwv_ttfb','cwv_fcp','route_change')`,
      )
      .all(cutoffMs) as Array<{
      event: string;
      duration_ms: number | null;
      meta_json: string | null;
    }>;

    const samples = new Map<string, number[]>();
    for (const row of rawRows) {
      let val: number | null = row.duration_ms;
      if (row.event === 'cwv_cls' && row.meta_json) {
        try {
          const parsed = JSON.parse(row.meta_json) as Record<string, unknown>;
          if (typeof parsed['value'] === 'number' && Number.isFinite(parsed['value'])) {
            val = parsed['value'];
          }
        } catch {
          /* ignore malformed json */
        }
      }
      if (val === null || !Number.isFinite(val)) continue;
      const list = samples.get(row.event) ?? [];
      list.push(val);
      samples.set(row.event, list);
    }

    const dailyFallback = this.db
      .prepare(
        `SELECT event, SUM(count) AS cnt, SUM(sum_duration_ms) AS sum_ms, MAX(max_duration_ms) AS max_ms
         FROM telemetry_daily
         WHERE day >= ? AND event IN ('cwv_lcp','cwv_inp','cwv_cls','cwv_ttfb','cwv_fcp','route_change')
         GROUP BY event`,
      )
      .all(cutoffDay) as Array<{ event: string; cnt: number; sum_ms: number; max_ms: number }>;
    const dailyByEvent = new Map(dailyFallback.map((r) => [r.event, r]));

    const result: WebVitalMetricSummary[] = [];
    for (const def of CWV_EVENTS) {
      const list = samples.get(def.event);
      if (list && list.length > 0) {
        list.sort((a, b) => a - b);
        const p50 = roundMetric(percentile(list, 50), def.unit);
        const p95 = roundMetric(percentile(list, 95), def.unit);
        const max = roundMetric(list[list.length - 1] ?? 0, def.unit);
        result.push({
          name: def.name,
          count: list.length,
          p50,
          p95,
          max,
          unit: def.unit,
          rating: classifyWebVital(def.name, p95),
        });
        continue;
      }
      const agg = dailyByEvent.get(def.event);
      if (agg && agg.cnt > 0 && def.unit === 'ms') {
        const avg = roundMetric(agg.sum_ms / agg.cnt, 'ms');
        const max = roundMetric(agg.max_ms, 'ms');
        result.push({
          name: def.name,
          count: Number(agg.cnt),
          p50: avg,
          p95: max,
          max,
          unit: 'ms',
          rating: classifyWebVital(def.name, max),
        });
      }
    }
    return result;
  }

  private computeSlowRoutes(cutoffMs: number): SlowRouteSummary[] {
    const rows = this.db
      .prepare(
        `SELECT route, duration_ms
         FROM telemetry_events
         WHERE ts_ms >= ?
           AND route IS NOT NULL AND route != ''
           AND duration_ms IS NOT NULL
           AND event IN ('cwv_lcp','cwv_ttfb','route_change','ssr_slow_render','cms_slow_response')`,
      )
      .all(cutoffMs) as Array<{ route: string; duration_ms: number }>;

    const byRoute = new Map<string, number[]>();
    for (const r of rows) {
      const arr = byRoute.get(r.route) ?? [];
      arr.push(r.duration_ms);
      byRoute.set(r.route, arr);
    }

    return Array.from(byRoute.entries())
      .map(([route, vals]) => {
        vals.sort((a, b) => a - b);
        return {
          route,
          count: vals.length,
          p95Ms: Math.round(percentile(vals, 95)),
          maxMs: Math.round(vals[vals.length - 1] ?? 0),
        };
      })
      .sort((a, b) => b.p95Ms - a.p95Ms)
      .slice(0, 10);
  }

  private computeFunnel(
    range: ObservabilityRange,
    cutoffMs: number,
    cutoffDay: string,
  ): FunnelCounter[] {
    const eventNames = FUNNEL_DEFS.map((f) => `'${f.event}'`).join(',');
    const stats = new Map<string, { total: number; ok: number; fail: number }>();

    if (range === '24h') {
      const rows = this.db
        .prepare(
          `SELECT event, level, status, repeat_count, meta_json
           FROM telemetry_events
           WHERE ts_ms >= ? AND event IN (${eventNames})`,
        )
        .all(cutoffMs) as Array<{
        event: string;
        level: LogLevel;
        status: number | null;
        repeat_count: number;
        meta_json: string | null;
      }>;
      for (const r of rows) {
        const entry = stats.get(r.event) ?? { total: 0, ok: 0, fail: 0 };
        const cnt = Number(r.repeat_count ?? 1);
        let ok =
          r.level !== 'error' && r.level !== 'warn' && !(r.status !== null && r.status >= 400);
        if (ok && r.meta_json) {
          try {
            const parsed = JSON.parse(r.meta_json) as Record<string, unknown>;
            if (parsed['ok'] === false) ok = false;
          } catch {
            /* ignore */
          }
        }
        entry.total += cnt;
        if (ok) entry.ok += cnt;
        else entry.fail += cnt;
        stats.set(r.event, entry);
      }
    } else {
      const rows = this.db
        .prepare(
          `SELECT event, SUM(count) AS total, SUM(ok_count) AS ok, SUM(fail_count) AS fail
           FROM telemetry_daily
           WHERE day >= ? AND event IN (${eventNames})
           GROUP BY event`,
        )
        .all(cutoffDay) as Array<{ event: string; total: number; ok: number; fail: number }>;
      for (const r of rows) {
        stats.set(r.event, {
          total: Number(r.total ?? 0),
          ok: Number(r.ok ?? 0),
          fail: Number(r.fail ?? 0),
        });
      }
    }

    return FUNNEL_DEFS.map((def) => {
      const found = stats.get(def.event);
      return {
        event: def.event,
        label: def.label,
        total: found?.total ?? 0,
        ok: found?.ok ?? 0,
        fail: found?.fail ?? 0,
      };
    });
  }

  private computeEmptySearches(cutoffMs: number): EmptySearchEntry[] {
    const rows = this.db
      .prepare(
        `SELECT ts, route, meta_json, repeat_count
         FROM telemetry_events
         WHERE ts_ms >= ? AND event = 'catalog_search' AND meta_json IS NOT NULL
         ORDER BY ts_ms DESC
         LIMIT 1000`,
      )
      .all(cutoffMs) as Array<{
      ts: string;
      route: string | null;
      meta_json: string;
      repeat_count: number;
    }>;

    const grouped = new Map<string, { count: number; lastSeen: string }>();
    for (const r of rows) {
      try {
        const meta = JSON.parse(r.meta_json) as Record<string, unknown>;
        const resultsCount =
          typeof meta['resultsCount'] === 'number'
            ? meta['resultsCount']
            : typeof meta['results_count'] === 'number'
              ? meta['results_count']
              : null;
        if (resultsCount !== 0) continue;
        const label =
          typeof meta['query'] === 'string' && meta['query'].trim()
            ? meta['query'].trim().slice(0, 80)
            : typeof meta['queryLength'] === 'number'
              ? `запрос (${meta['queryLength']} симв., ${r.route ?? '/catalog'})`
              : (r.route ?? '/catalog');
        const prev = grouped.get(label);
        const cnt = Number(r.repeat_count ?? 1);
        if (!prev) {
          grouped.set(label, { count: cnt, lastSeen: r.ts });
        } else {
          prev.count += cnt;
          if (r.ts > prev.lastSeen) prev.lastSeen = r.ts;
        }
      } catch {
        /* ignore malformed json */
      }
    }

    return Array.from(grouped.entries())
      .map(([query, info]) => ({ query, count: info.count, lastSeen: info.lastSeen }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 15);
  }

  queryEvents(query: TelemetryEventsQuery): ObservabilityEventsResponse {
    const nowMs = this.nowFn();
    const cutoffMs = nowMs - rangeToMs(query.range);
    const limit = Math.min(200, Math.max(1, Math.round(query.limit ?? 80)));

    const where: string[] = ['ts_ms >= ?'];
    const params: unknown[] = [cutoffMs];

    if (query.stream && query.stream !== 'all') {
      where.push('stream = ?');
      params.push(query.stream);
    }
    if (query.level && query.level !== 'all') {
      where.push('level = ?');
      params.push(query.level);
    }
    const q = query.q?.trim();
    if (q) {
      const escaped = q.replace(/[\\%_]/g, '\\$&');
      const pattern = `%${escaped}%`;
      where.push(
        "(event LIKE ? ESCAPE '\\' OR message LIKE ? ESCAPE '\\' OR route LIKE ? ESCAPE '\\' OR correlation_id LIKE ? ESCAPE '\\' OR module LIKE ? ESCAPE '\\')",
      );
      params.push(pattern, pattern, pattern, pattern, pattern);
    }

    const whereSql = where.join(' AND ');
    const countRow = this.db
      .prepare(`SELECT COUNT(*) AS cnt FROM telemetry_events WHERE ${whereSql}`)
      .get(...params) as { cnt?: number } | undefined;

    const rows = this.db
      .prepare(
        `SELECT id, ts, stream, level, module, component, event, message, route,
                status, duration_ms, correlation_id, repeat_count, meta_json
         FROM telemetry_events
         WHERE ${whereSql}
         ORDER BY ts_ms DESC, id DESC
         LIMIT ?`,
      )
      .all(...params, limit) as Array<{
      id: number;
      ts: string;
      stream: LogStream;
      level: LogLevel;
      module: string;
      component: string | null;
      event: string;
      message: string;
      route: string | null;
      status: number | null;
      duration_ms: number | null;
      correlation_id: string | null;
      repeat_count: number;
      meta_json: string | null;
    }>;

    const events: ObservabilityEventRow[] = rows.map((r) => {
      let meta: Readonly<Record<string, unknown>> | null = null;
      if (r.meta_json) {
        try {
          meta = JSON.parse(r.meta_json) as Record<string, unknown>;
        } catch {
          meta = null;
        }
      }
      return {
        id: r.id,
        ts: r.ts,
        stream: r.stream,
        level: r.level,
        module: r.module,
        component: r.component,
        event: r.event,
        message: r.message,
        route: r.route,
        status: r.status,
        durationMs: r.duration_ms,
        correlationId: r.correlation_id,
        repeatCount: r.repeat_count,
        meta,
      };
    });

    return {
      range: query.range,
      total: Number(countRow?.cnt ?? 0),
      limit,
      events,
    };
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.db.close();
  }
}

let singletonStore: TelemetryStore | null = null;
let lastInitFailureAt = 0;

function collectTelemetrySecrets(env: Readonly<Record<string, string | undefined>>): string[] {
  const list = [...collectEnvSecrets(env)];
  const ingestKey = env['WHG_TELEMETRY_INGEST_KEY']?.trim();
  if (ingestKey && ingestKey.length >= 6) list.push(ingestKey);
  return list;
}

export function getTelemetryStore(): TelemetryStore | null {
  if (singletonStore) return singletonStore;
  const now = Date.now();
  if (lastInitFailureAt > 0 && now - lastInitFailureAt < INIT_RETRY_COOLDOWN_MS) {
    return null;
  }
  try {
    singletonStore = new TelemetryStore({
      extraSecrets: collectTelemetrySecrets(process.env),
    });
    lastInitFailureAt = 0;
    return singletonStore;
  } catch (err) {
    lastInitFailureAt = now;
    console.error('[whg:telemetry-store] failed to open telemetry DB:', err);
    return null;
  }
}

export function resetTelemetryStoreForTests(): void {
  if (singletonStore) {
    singletonStore.close();
    singletonStore = null;
  }
  lastInitFailureAt = 0;
}
