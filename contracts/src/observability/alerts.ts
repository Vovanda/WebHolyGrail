import { scrubLogText } from './redact';
import { DEFAULT_ALERT_RULES, type AlertEvent, type AlertRule, type LogRecord } from './types';

/**
 * Движок алертинга Уровня 1 (одиночный инстанс без внешней инфраструктуры, ADR-009).
 *
 * @remarks
 * Считает срабатывания по скользящему окну (`windowSeconds`), учитывает вес
 * дедуплицированных сводок (`repeat_count ?? 1`), выдерживает `cooldownSeconds`
 * на каждое правило и возвращает чистый `AlertEvent` с обрезанным и очищенным
 * от секретов `sample` (<= 240 символов). Транспорт доставки (Telegram/webhook)
 * подключается снаружи через колбэк.
 */

export interface LogAlertEngineOptions {
  readonly rules?: readonly AlertRule[];
  readonly now?: () => number;
  readonly extraSecrets?: readonly string[];
}

interface SecondBucket {
  readonly sec: number;
  weight: number;
}

const MAX_SAMPLE_LENGTH = 240;

function matchesRule(rule: AlertRule, record: LogRecord): boolean {
  const m = rule.match;
  if (m.stream && record.stream !== m.stream) return false;
  if (m.streams && m.streams.length > 0 && !m.streams.includes(record.stream)) return false;
  if (m.levels && m.levels.length > 0 && !m.levels.includes(record.level)) return false;
  if (m.events && m.events.length > 0 && !m.events.includes(record.event)) return false;
  if (m.eventPrefix && !record.event.startsWith(m.eventPrefix)) return false;
  if (m.minStatus !== undefined) {
    if (record.status === undefined || record.status < m.minStatus) return false;
  }
  if (m.minDurationMs !== undefined) {
    if (record.durationMs === undefined || record.durationMs < m.minDurationMs) return false;
  }
  if (m.metricName !== undefined) {
    const metric = record.meta?.['metric'];
    if (metric !== m.metricName) return false;
  }
  return true;
}

function buildSample(record: LogRecord, extraSecrets?: readonly string[]): string {
  const parts = [
    `[${record.stream}/${record.level}]`,
    record.module,
    record.event,
    record.route ? `(${record.route})` : '',
    record.status ? `HTTP ${record.status}` : '',
    record.durationMs !== undefined ? `${record.durationMs}ms` : '',
    '-',
    record.message,
  ].filter(Boolean);
  const scrubbed = scrubLogText(parts.join(' '), extraSecrets);
  return scrubbed.length > MAX_SAMPLE_LENGTH
    ? `${scrubbed.slice(0, MAX_SAMPLE_LENGTH - 1)}…`
    : scrubbed;
}

export class LogAlertEngine {
  private readonly rules: readonly AlertRule[];
  private readonly now: () => number;
  private readonly extraSecrets?: readonly string[] | undefined;
  private readonly windows = new Map<string, SecondBucket[]>();
  private readonly lastFiredAt = new Map<string, number>();

  constructor(options?: LogAlertEngineOptions) {
    this.rules = options?.rules ?? DEFAULT_ALERT_RULES;
    this.now = options?.now ?? (() => Date.now());
    this.extraSecrets = options?.extraSecrets;
  }

  /** Прогоняет запись через все активные правила и возвращает сработавшие алерты. */
  evaluate(record: LogRecord): AlertEvent[] {
    const nowMs = this.now();
    const nowSec = Math.floor(nowMs / 1000);
    const weight = Math.max(1, record.repeat_count ?? 1);
    const triggered: AlertEvent[] = [];

    for (const rule of this.rules) {
      if (!rule.enabled) continue;
      if (!matchesRule(rule, record)) continue;

      const cutoffSec = nowSec - rule.windowSeconds + 1;
      const list = this.windows.get(rule.id) ?? [];
      let writeIdx = 0;
      let total = 0;
      for (let i = 0; i < list.length; i += 1) {
        const entry = list[i]!;
        if (entry.sec >= cutoffSec) {
          list[writeIdx] = entry;
          writeIdx += 1;
          total += entry.weight;
        }
      }
      list.length = writeIdx;

      const last = list[list.length - 1];
      if (last && last.sec === nowSec) {
        last.weight += weight;
      } else {
        list.push({ sec: nowSec, weight });
      }
      total += weight;
      this.windows.set(rule.id, list);

      if (total < rule.threshold) continue;

      const prevFired = this.lastFiredAt.get(rule.id);
      if (prevFired !== undefined && nowMs - prevFired < rule.cooldownSeconds * 1000) {
        continue;
      }

      this.lastFiredAt.set(rule.id, nowMs);
      triggered.push({
        ruleId: rule.id,
        ruleName: rule.name,
        severity: rule.severity,
        stream: record.stream,
        site: record.site,
        count: total,
        threshold: rule.threshold,
        windowSeconds: rule.windowSeconds,
        triggeredAt: new Date(nowMs).toISOString(),
        sample: buildSample(record, this.extraSecrets),
      });
    }

    return triggered;
  }

  reset(): void {
    this.windows.clear();
    this.lastFiredAt.clear();
  }
}
