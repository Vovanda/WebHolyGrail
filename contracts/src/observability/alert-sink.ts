import type { AlertEvent } from './types';

/**
 * Общий транспорт доставки алертов Уровня 1 (Telegram Bot API и/или webhook, ADR-009).
 *
 * @remarks
 * Используется и в `client`, и в `cms` (без дублирования и без `node:*`).
 * Если env-переменные не заданы — no-op.
 */

export interface AlertSinkConfig {
  readonly telegramBotToken?: string | undefined;
  readonly telegramChatId?: string | undefined;
  readonly webhookUrl?: string | undefined;
  readonly timeoutMs?: number | undefined;
  readonly fetchImpl?: typeof fetch | undefined;
}

export function readAlertSinkConfig(
  env?: Readonly<Record<string, string | undefined>> | null,
): AlertSinkConfig {
  if (!env) return {};
  return {
    telegramBotToken: env['WHG_ALERT_TELEGRAM_BOT_TOKEN']?.trim() || undefined,
    telegramChatId: env['WHG_ALERT_TELEGRAM_CHAT_ID']?.trim() || undefined,
    webhookUrl: env['WHG_ALERT_WEBHOOK_URL']?.trim() || undefined,
  };
}

export function hasAlertSinkConfigured(config: AlertSinkConfig): boolean {
  return Boolean((config.telegramBotToken && config.telegramChatId) || config.webhookUrl);
}

export function formatAlertMessage(alert: AlertEvent): string {
  const tag = alert.severity === 'critical' ? '[CRITICAL]' : '[WARN]';
  return [
    `${tag} ${alert.site} - ${alert.ruleName} (${alert.ruleId})`,
    `Поток: ${alert.stream} | Срабатываний: ${alert.count}/${alert.threshold} за ${alert.windowSeconds}s`,
    `Пример: ${alert.sample}`,
  ].join('\n');
}

export async function dispatchAlert(
  alert: AlertEvent,
  config: AlertSinkConfig,
): Promise<{ readonly telegram: boolean; readonly webhook: boolean }> {
  const fetchFn = config.fetchImpl ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') return { telegram: false, webhook: false };

  const timeoutMs = config.timeoutMs ?? 3_000;
  let telegramOk = false;
  let webhookOk = false;
  const tasks: Promise<void>[] = [];

  if (config.telegramBotToken && config.telegramChatId) {
    const url = `https://api.telegram.org/bot${config.telegramBotToken}/sendMessage`;
    tasks.push(
      fetchFn(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          chat_id: config.telegramChatId,
          text: formatAlertMessage(alert),
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      })
        .then((res) => {
          telegramOk = res.ok;
        })
        .catch(() => {
          telegramOk = false;
        }),
    );
  }

  if (config.webhookUrl && /^https?:\/\//i.test(config.webhookUrl)) {
    tasks.push(
      fetchFn(config.webhookUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(alert),
        signal: AbortSignal.timeout(timeoutMs),
      })
        .then((res) => {
          webhookOk = res.ok;
        })
        .catch(() => {
          webhookOk = false;
        }),
    );
  }

  if (tasks.length > 0) {
    await Promise.all(tasks);
  }
  return { telegram: telegramOk, webhook: webhookOk };
}
