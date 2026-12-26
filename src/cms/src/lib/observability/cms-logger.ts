import { AsyncLocalStorage } from 'node:async_hooks';

import {
  LogAlertEngine,
  collectEnvSecrets,
  createLogger,
  dispatchAlert,
  hasAlertSinkConfigured,
  isValidRequestId,
  readAlertSinkConfig,
  type LogContext,
  type LogRecord,
  type StructuredLogger,
} from 'contracts';

import { getTelemetryStore } from './telemetry-store';

/**
 * Структурированный leaf-логгер потока `cms` (ADR-009).
 *
 * @remarks
 * Пишет JSON в `stdout` с `stream: 'cms'`, пробрасывает `correlation_id` из
 * `x-request-id`, пишет события в локальную `*.telemetry.db` и подключён к
 * общему транспорту алертов Уровня 1 из `contracts`.
 */

export const CMS_REQUEST_ID_HEADER = 'x-request-id';

const cmsStorage = new AsyncLocalStorage<LogContext>();

export function resolveCmsRequestId(
  headers?:
    | { get(name: string): string | null }
    | Readonly<Record<string, string | string[] | undefined>>
    | null,
): string {
  if (headers) {
    let raw: string | null | undefined;
    if (typeof (headers as { get?: unknown }).get === 'function') {
      raw = (headers as { get(name: string): string | null }).get(CMS_REQUEST_ID_HEADER);
    } else {
      const val = (headers as Record<string, string | string[] | undefined>)[CMS_REQUEST_ID_HEADER];
      raw = Array.isArray(val) ? val[0] : val;
    }
    if (isValidRequestId(raw)) return raw;
  }
  return globalThis.crypto.randomUUID();
}

const siteName =
  process.env['SITE_SLUG']?.trim() ||
  process.env['NEXT_PUBLIC_SITE_URL']?.replace(/^https?:\/\//, '').replace(/\/.*$/, '') ||
  'whg-site';

const envSecrets = collectEnvSecrets(process.env);
const alertEngine = new LogAlertEngine({ extraSecrets: envSecrets });

function stdoutWriter(line: string): void {
  if (typeof process !== 'undefined' && process.stdout?.write) {
    process.stdout.write(`${line}\n`);
  } else {
    console.log(line);
  }
}

function buildMetaWithError(record: LogRecord): Readonly<Record<string, unknown>> | undefined {
  if (!record.error) return record.meta;
  return {
    ...(record.meta ?? {}),
    errorName: record.error.name,
    errorMessage: record.error.message,
    ...(record.error.digest ? { errorDigest: record.error.digest } : {}),
  };
}

function handleRecordForAlerts(record: LogRecord): void {
  if (process.env['NODE_ENV'] !== 'test' && record.level !== 'debug') {
    try {
      const store = getTelemetryStore();
      store?.recordMany([
        {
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
          meta: buildMetaWithError(record),
        },
      ]);
    } catch {
      /* telemetry store failure must never break request handling */
    }
  }
  const sinkCfg = readAlertSinkConfig(process.env);
  if (!hasAlertSinkConfigured(sinkCfg)) return;
  const alerts = alertEngine.evaluate(record);
  for (const alert of alerts) {
    void dispatchAlert(alert, sinkCfg);
  }
}

export const cmsLogger: StructuredLogger = createLogger({
  stream: 'cms',
  service: 'cms',
  site: siteName,
  module: 'cms',
  env: process.env,
  extraSecrets: envSecrets,
  getContext: () => cmsStorage.getStore(),
  writer: stdoutWriter,
  onRecord: handleRecordForAlerts,
});

if (typeof setInterval === 'function' && process.env['NODE_ENV'] !== 'test') {
  const timer = setInterval(() => {
    cmsLogger.flushDue();
  }, 5_000);
  if (typeof (timer as { unref?: () => void }).unref === 'function') {
    (timer as { unref: () => void }).unref();
  }
}
