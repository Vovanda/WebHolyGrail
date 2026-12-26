import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';

import {
  LogAlertEngine,
  collectEnvSecrets,
  createLogger,
  isValidRequestId,
  type LogContext,
  type LogRecord,
  type StructuredLogger,
} from 'contracts';

import { REQUEST_ID_HEADER } from '../pathname-header';

import { dispatchAlert, readAlertSinkConfig } from './alert-sink';

/**
 * Серверный leaf-логгер `client` с двумя раздельными потоками:
 * - `client-ssr`: SSR-рендер, `api-client`, route handlers, `instrumentation.ts`;
 * - `client-ux`: клиентские события из браузера через `POST /internal/telemetry`.
 *
 * Оба потока пишут структурированный JSON в `stdout` (для `json-file` ротации
 * и `VictoriaLogs`/`Vector`) и подключены к Уровню 1 алертинга (`LogAlertEngine`).
 */

const logStorage = new AsyncLocalStorage<LogContext>();

export function runWithLogContext<T>(ctx: LogContext, fn: () => T): T {
  return logStorage.run(ctx, fn);
}

export function getLogContext(): LogContext | undefined {
  return logStorage.getStore();
}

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
  return crypto.randomUUID();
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
  const alerts = alertEngine.evaluate(record);
  if (alerts.length === 0) return;
  const sinkCfg = readAlertSinkConfig(process.env);
  if (!sinkCfg.telegramBotToken && !sinkCfg.webhookUrl) return;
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

export function flushServerLoggers(): void {
  ssrLogger.flush();
  uxIngestLogger.flush();
}
