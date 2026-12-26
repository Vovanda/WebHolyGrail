import type { LogRecord } from './types';

/**
 * LRU-дедупликатор повторяющегося шума логов (Sentry/SAM-паттерн, ADR-009).
 *
 * @remarks
 * Первое вхождение уходит немедленно. Повторы с тем же отпечатком копятся в
 * LRU-бакете (ограничен `maxKeys`) и сбрасываются сводной записью с полями
 * `repeat_count`, `repeat_first_ts`, `repeat_last_ts`, `repeat_rate_s` по
 * интервалу `flushMs`, паузе `idleMs`, вытеснению LRU или явному `flushAll()`.
 */

export interface LogDeduplicatorOptions {
  readonly maxKeys?: number;
  readonly flushMs?: number;
  readonly idleMs?: number;
  /** Какие уровни схлопываются (по умолчанию только шум `warn`/`error`, не теряя `info`-метрики). */
  readonly levels?: readonly LogRecord['level'][];
  readonly now?: () => number;
}

interface DedupBucket {
  readonly key: string;
  readonly template: LogRecord;
  count: number;
  firstMs: number;
  lastMs: number;
  firstTs: string;
  lastTs: string;
}

const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const HOST_PORT_RE = /\b(?:\d{1,3}\.){3}\d{1,3}:\d+\b/g;
const DURATION_RE = /\b\d+(?:\.\d+)?\s?(?:ms|s|px|kb|mb)\b/gi;
const LONG_NUM_RE = /\b\d{3,}\b/g;

/** Нормализует изменчивые числа, UUID, тайминги и IP:port для устойчивого отпечатка. */
export function normalizeLogSignature(text: string): string {
  return text
    .replace(UUID_RE, '<UUID>')
    .replace(HOST_PORT_RE, '<HOST>:<PORT>')
    .replace(DURATION_RE, '<NUM>')
    .replace(LONG_NUM_RE, '<N>');
}

function fingerprintOf(record: LogRecord): string {
  const sig = normalizeLogSignature(record.message);
  return `${record.stream}|${record.level}|${record.module}|${record.component ?? ''}|${record.event}|${record.route ?? ''}|${record.status ?? ''}|${sig}`;
}

function buildSummaryRecord(bucket: DedupBucket): LogRecord {
  const spanSec = Math.max(0.001, (bucket.lastMs - bucket.firstMs) / 1000);
  const rate = Math.round((bucket.count / spanSec) * 100) / 100;
  return {
    ...bucket.template,
    ts: bucket.lastTs,
    repeat_count: bucket.count,
    repeat_first_ts: bucket.firstTs,
    repeat_last_ts: bucket.lastTs,
    repeat_rate_s: rate,
  };
}

export class LogDeduplicator {
  private readonly maxKeys: number;
  private readonly flushMs: number;
  private readonly idleMs: number;
  private readonly levels: ReadonlySet<LogRecord['level']>;
  private readonly now: () => number;
  private readonly buckets = new Map<string, DedupBucket>();

  constructor(options?: LogDeduplicatorOptions) {
    this.maxKeys = options?.maxKeys ?? 256;
    this.flushMs = options?.flushMs ?? 300_000;
    this.idleMs = options?.idleMs ?? 2_000;
    this.levels = new Set(options?.levels ?? ['warn', 'error']);
    this.now = options?.now ?? (() => Date.now());
  }

  /**
   * Обрабатывает новую запись: возвращает массив записей, которые нужно
   * немедленно записать в выходной поток (0, 1 или 2 при сбросе старого бакета).
   */
  ingest(record: LogRecord): LogRecord[] {
    const out: LogRecord[] = [];
    const currentMs = this.now();
    this.collectDue(currentMs, out);

    if (!this.levels.has(record.level)) {
      out.push(record);
      return out;
    }

    const key = fingerprintOf(record);
    const existing = this.buckets.get(key);
    if (!existing) {
      // Первое вхождение уходит сразу; создаём бакет с count=0 для отслеживания повторов.
      this.evictIfFull(out);
      this.buckets.set(key, {
        key,
        template: record,
        count: 0,
        firstMs: currentMs,
        lastMs: currentMs,
        firstTs: record.ts,
        lastTs: record.ts,
      });
      out.push(record);
      return out;
    }

    // Обновляем LRU-позицию.
    this.buckets.delete(key);
    if (existing.count === 0) {
      existing.firstMs = currentMs;
      existing.firstTs = record.ts;
    }
    existing.count += 1;
    existing.lastMs = currentMs;
    existing.lastTs = record.ts;
    this.buckets.set(key, existing);

    if (currentMs - existing.firstMs >= this.flushMs) {
      out.push(buildSummaryRecord(existing));
      existing.count = 0;
      existing.firstMs = currentMs;
      existing.firstTs = record.ts;
    }
    return out;
  }

  /** Сбрасывает все бакеты, у которых истёк `idleMs` или `flushMs`. */
  flushDue(): LogRecord[] {
    const out: LogRecord[] = [];
    this.collectDue(this.now(), out);
    return out;
  }

  /** Принудительно сбрасывает все накопленные повторы (например, при остановке процесса). */
  flushAll(): LogRecord[] {
    const out: LogRecord[] = [];
    for (const bucket of this.buckets.values()) {
      if (bucket.count > 0) {
        out.push(buildSummaryRecord(bucket));
      }
    }
    this.buckets.clear();
    return out;
  }

  get size(): number {
    return this.buckets.size;
  }

  private collectDue(currentMs: number, out: LogRecord[]): void {
    for (const [key, bucket] of Array.from(this.buckets.entries())) {
      const idleElapsed = currentMs - bucket.lastMs >= this.idleMs;
      const flushElapsed = bucket.count > 0 && currentMs - bucket.firstMs >= this.flushMs;
      if (flushElapsed) {
        out.push(buildSummaryRecord(bucket));
        bucket.count = 0;
        bucket.firstMs = currentMs;
        bucket.firstTs = bucket.lastTs;
      } else if (idleElapsed) {
        if (bucket.count > 0) {
          out.push(buildSummaryRecord(bucket));
        }
        this.buckets.delete(key);
      }
    }
  }

  private evictIfFull(out: LogRecord[]): void {
    while (this.buckets.size >= this.maxKeys) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.buckets.get(oldestKey);
      this.buckets.delete(oldestKey);
      if (oldest && oldest.count > 0) {
        out.push(buildSummaryRecord(oldest));
      }
    }
  }
}
