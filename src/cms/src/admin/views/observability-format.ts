import type {
  HealthComponentStatus,
  LogLevel,
  LogStream,
  ObservabilityRange,
  WebVitalRating,
} from 'contracts';

/** Чистые форматтеры для экрана `/admin/observability` (R11). */

export const RANGE_LABELS: Readonly<Record<ObservabilityRange, string>> = {
  '24h': '24 часа',
  '7d': '7 дней',
  '30d': '30 дней',
  '90d': '90 дней',
  '365d': '1 год',
};

export const STREAM_LABELS: Readonly<Record<LogStream | 'all', string>> = {
  all: 'Все потоки',
  'client-ux': 'Браузер (client-ux)',
  'client-ssr': 'SSR (client-ssr)',
  cms: 'CMS (cms)',
};

export const LEVEL_LABELS: Readonly<Record<LogLevel | 'all', string>> = {
  all: 'Все уровни',
  error: 'Ошибки',
  warn: 'Предупреждения',
  info: 'Информация',
  debug: 'Отладка',
};

export const COMPONENT_LABELS: Readonly<Record<string, string>> = {
  sqlite: 'База данных (SQLite)',
  s3: 'Хранилище медиа (S3)',
  mail: 'Почта (SMTP / Resend)',
};

export const RATING_LABELS: Readonly<Record<WebVitalRating, string>> = {
  good: 'Хорошо',
  'needs-improvement': 'Требует внимания',
  poor: 'Медленно',
};

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Б';
  if (bytes < 1024) return `${Math.round(bytes)} Б`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} КБ`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} МБ`;
}

export function formatMetricValue(value: number, unit: 'ms' | 'score'): string {
  if (unit === 'score') return value.toFixed(3);
  if (value >= 1000) return `${(value / 1000).toFixed(2)} с`;
  return `${Math.round(value)} мс`;
}

export function formatShortTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatHealthStatus(status: HealthComponentStatus): {
  readonly label: string;
  readonly tone: 'ok' | 'warn' | 'error' | 'muted';
} {
  if (status === 'ok') return { label: 'Работает', tone: 'ok' };
  if (status === 'disabled') return { label: 'Не настроено', tone: 'muted' };
  if (status === 'timeout') return { label: 'Таймаут', tone: 'warn' };
  return { label: status.replace(/^down:\s*/, 'Сбой: '), tone: 'error' };
}
