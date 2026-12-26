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

import { REQUEST_ID_HEADER } from '../pathname-header';
import { flushTelemetryForwarder, forwardLogRecordToCms } from './forward-to-cms';

/**
 * Серверный leaf-логгер `client` с двумя раздельными потоками:
 * - `client-ssr`: SSR-рендер, `api-client`, route handlers, `instrumentation.ts`;
 * - `client-ux`: клиентские события из браузера через `POST /internal/telemetry`.
 */

const logStorage = new AsyncLocalStorage<LogContext>();

export function resolveRequestId(
  headers?:
    | { get(name: string): string | null }
    | Readonly<Record<string, string | string[] | undefined>>
    | null,
): string {
  if (headers) {
    let raw: string | null | undefined;
    if (typeof (headers as { get?: unknown }).get === 'function') {
      raw = (headers as { get(name: string): string | null }).get(REQUEST_ID_HEADER);
    } else {
      const val = (headers as Record<string, string | string[] | undefined>)[REQUEST_ID_HEADER];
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

function handleRecordForAlerts(record: LogRecord): void {
  forwardLogRecordToCms(record);
  const sinkCfg = readAlertSinkConfig(process.env);
  if (!hasAlertSinkConfigured(sinkCfg)) return;
  const alerts = alertEngine.evaluate(record);
  for (const alert of alerts) {
    void dispatchAlert(alert, sinkCfg);
  }
}

export const ssrLogger: StructuredLogger = createLogger({
  stream: 'client-ssr',
  service: 'client',
  site: siteName,
  module: 'ssr',
  env: process.env,
  extraSecrets: envSecrets,
  getContext: () => logStorage.getStore(),
  writer: stdoutWriter,
  onRecord: handleRecordForAlerts,
});

export const uxIngestLogger: StructuredLogger = createLogger({
  stream: 'client-ux',
  service: 'client',
  site: siteName,
  module: 'ux',
  env: process.env,
  extraSecrets: envSecrets,
  getContext: () => logStorage.getStore(),
  writer: stdoutWriter,
  onRecord: handleRecordForAlerts,
});

if (typeof setInterval === 'function' && process.env['NODE_ENV'] !== 'test') {
  const timer = setInterval(() => {
    ssrLogger.flushDue();
    uxIngestLogger.flushDue();
  }, 5_000);
  if (typeof (timer as { unref?: () => void }).unref === 'function') {
    (timer as { unref: () => void }).unref();
  }
}

export function flushServerLoggers(): void {
  ssrLogger.flush();
  uxIngestLogger.flush();
  void flushTelemetryForwarder();
}
