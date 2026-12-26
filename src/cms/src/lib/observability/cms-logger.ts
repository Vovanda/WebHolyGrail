import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';

import {
  LogAlertEngine,
  collectEnvSecrets,
  createLogger,
  isValidRequestId,
  type AlertEvent,
  type LogContext,
  type LogRecord,
  type StructuredLogger,
} from 'contracts';

/**
 * Структурированный leaf-логгер потока `cms` (ADR-009).
 *
 * @remarks
 * Пишет JSON в `stdout` с `stream: 'cms'`, пробрасывает `correlation_id` из
 * `x-request-id` и подключён к движку алертов Уровня 1 (Telegram / webhook).
 */

export const CMS_REQUEST_ID_HEADER = 'x-request-id';

const cmsStorage = new AsyncLocalStorage<LogContext>();

export function runWithCmsLogContext<T>(ctx: LogContext, fn: () => T): T {
  return cmsStorage.run(ctx, fn);
}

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

async function sendAlert(alert: AlertEvent): Promise<void> {
  const bot = process.env['WHG_ALERT_TELEGRAM_BOT_TOKEN']?.trim();
  const chat = process.env['WHG_ALERT_TELEGRAM_CHAT_ID']?.trim();
  const webhook = process.env['WHG_ALERT_WEBHOOK_URL']?.trim();
  if (!bot && !webhook) return;

  const tasks: Promise<unknown>[] = [];
  if (bot && chat) {
    const text = `[${alert.severity.toUpperCase()}] ${alert.site} - ${alert.ruleName} (${alert.count}/${alert.threshold} за ${alert.windowSeconds}s)\n${alert.sample}`;
    tasks.push(
      fetch(`https://api.telegram.org/bot${bot}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
        signal: AbortSignal.timeout(3_000),
      }).catch(() => undefined),
    );
  }
  if (webhook && /^https?:\/\//i.test(webhook)) {
    tasks.push(
      fetch(webhook, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(alert),
        signal: AbortSignal.timeout(3_000),
      }).catch(() => undefined),
    );
  }
  await Promise.all(tasks);
}

function handleRecordForAlerts(record: LogRecord): void {
  const alerts = alertEngine.evaluate(record);
  for (const alert of alerts) {
    void sendAlert(alert);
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
