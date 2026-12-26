import { createHmac } from 'node:crypto';

import type { LogRecord, ObservabilityIngestRecord } from 'contracts';

import { CMS_URL } from '../cms-url';

/**
 * Буферизованная доставка логов `client-ux` и `client-ssr` в CMS `telemetry.db` (ADR-009).
 *
 * @remarks
 * Работает полностью в фоне (fire-and-forget): ограниченный буфер (200 записей),
 * жёсткий таймаут 3с, никогда не бросает исключений и не замедляет SSR/API.
 */

const TELEMETRY_INGEST_HEADER = 'x-whg-telemetry-key';
const HMAC_LABEL = 'whg-telemetry-ingest-v1';
const MAX_QUEUE = 200;
const BATCH_SIZE = 25;
const FLUSH_DELAY_MS = 250;
const FORWARD_TIMEOUT_MS = 3_000;

export function resolveClientTelemetryKey(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string | null {
  const explicit = env['WHG_TELEMETRY_INGEST_KEY']?.trim();
  if (explicit) return explicit;
  const secret = env['PAYLOAD_SECRET']?.trim();
  if (!secret) return null;
  return createHmac('sha256', secret).update(HMAC_LABEL).digest('hex');
}

export function toIngestRecord(record: LogRecord): ObservabilityIngestRecord {
  const meta = record.error
    ? {
        ...(record.meta ?? {}),
        errorName: record.error.name,
        errorMessage: record.error.message,
        ...(record.error.digest ? { errorDigest: record.error.digest } : {}),
      }
    : record.meta;
  return {
    ts: record.ts,
    stream: record.stream,
    level: record.level,
    module: record.module,
    component: record.component,
    event: record.event,
    message: record.message,
    route: record.route,
    status: record.status,
    durationMs: record.durationMs,
    correlation_id: record.correlation_id,
    repeat_count: record.repeat_count,
    meta,
  };
}

export function shouldForwardToCms(record: LogRecord): boolean {
  if (record.level === 'debug') return false;
  if (record.stream === 'client-ux') return true;
  if (record.stream === 'client-ssr') {
    return record.level === 'warn' || record.level === 'error';
  }
  return false;
}

export interface TelemetryForwarderDeps {
  readonly cmsUrl?: string | undefined;
  readonly env?: Readonly<Record<string, string | undefined>> | undefined;
  readonly fetchFn?: typeof fetch | undefined;
  readonly flushDelayMs?: number | undefined;
}

export function createTelemetryForwarder(deps: TelemetryForwarderDeps = {}) {
  const queue: ObservabilityIngestRecord[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inflight = false;

  async function flush(): Promise<void> {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (inflight || queue.length === 0) return;

    const env = deps.env ?? process.env;
    const key = resolveClientTelemetryKey(env);
    if (!key) {
      queue.length = 0;
      return;
    }

    const baseUrl = (deps.cmsUrl ?? CMS_URL).replace(/\/$/, '');
    const fetchImpl = deps.fetchFn ?? fetch;

    inflight = true;
    try {
      while (queue.length > 0) {
        const batch = queue.splice(0, BATCH_SIZE);
        const res = await fetchImpl(`${baseUrl}/api/observability/ingest`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            [TELEMETRY_INGEST_HEADER]: key,
          },
          body: JSON.stringify({ records: batch }),
          signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
        }).catch(() => undefined);
        await res?.body?.cancel().catch(() => undefined);
      }
    } finally {
      inflight = false;
    }
  }

  function enqueue(record: LogRecord): void {
    if (!shouldForwardToCms(record)) return;
    if (queue.length >= MAX_QUEUE) {
      queue.shift();
    }
    queue.push(toIngestRecord(record));
    if (queue.length >= BATCH_SIZE) {
      void flush();
      return;
    }
    if (!timer) {
      timer = setTimeout(() => {
        timer = null;
        void flush();
      }, deps.flushDelayMs ?? FLUSH_DELAY_MS);
      if (typeof (timer as { unref?: () => void }).unref === 'function') {
        (timer as { unref: () => void }).unref();
      }
    }
  }

  return { enqueue, flush, pendingCount: () => queue.length };
}

const defaultForwarder = createTelemetryForwarder();

export function forwardLogRecordToCms(record: LogRecord): void {
  if (process.env['NODE_ENV'] === 'test') return;
  defaultForwarder.enqueue(record);
}

export function flushTelemetryForwarder(): Promise<void> {
  return defaultForwarder.flush();
}
