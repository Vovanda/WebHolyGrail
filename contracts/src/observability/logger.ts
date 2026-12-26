import { LogDeduplicator, type LogDeduplicatorOptions } from './dedup';
import { sanitizeLogRoute, scrubLogText, scrubLogValue } from './redact';
import {
  LOG_LEVEL_ORDER,
  resolveLogFormat,
  resolveStreamLogLevel,
  type LogErrorPayload,
  type LogFormat,
  type LogLevel,
  type LogRecord,
  type LogStream,
} from './types';

/**
 * Единый leaf-логгер Web Holy Grail с тремя потоками (`client-ux`, `client-ssr`, `cms`).
 *
 * @remarks
 * Без зависимостей от `node:*`: запись строки (`writer`), чтение контекста
 * (`getContext`, например из `AsyncLocalStorage`) и обработка записей (`onRecord`,
 * например для `LogAlertEngine`) внедряются через интерфейс конфигурации.
 */

export interface LogContext {
  readonly correlation_id?: string | undefined;
  readonly route?: string | undefined;
}

export interface LogFields {
  readonly component?: string | undefined;
  readonly correlation_id?: string | undefined;
  readonly route?: string | undefined;
  readonly status?: number | undefined;
  readonly durationMs?: number | undefined;
  readonly error?: unknown;
  readonly meta?: Readonly<Record<string, unknown>> | undefined;
  readonly ts?: string | undefined;
}

export interface LoggerConfig {
  readonly stream: LogStream;
  readonly service: string;
  readonly site: string;
  readonly module: string;
  readonly component?: string | undefined;
  readonly level?: LogLevel | undefined;
  readonly format?: LogFormat | undefined;
  readonly env?: Readonly<Record<string, string | undefined>> | null;
  readonly extraSecrets?: readonly string[] | undefined;
  readonly getContext?: (() => LogContext | undefined) | undefined;
  readonly writer?: ((line: string, record: LogRecord) => void) | undefined;
  readonly deduplicator?: LogDeduplicator | false | undefined;
  readonly dedupOptions?: LogDeduplicatorOptions | undefined;
  readonly onRecord?: ((record: LogRecord) => void) | undefined;
  readonly now?: (() => number) | undefined;
}

export interface StructuredLogger {
  readonly stream: LogStream;
  readonly level: LogLevel;
  debug(event: string, message: string, fields?: LogFields): void;
  info(event: string, message: string, fields?: LogFields): void;
  warn(event: string, message: string, fields?: LogFields): void;
  error(event: string, message: string, fields?: LogFields): void;
  log(level: LogLevel, event: string, message: string, fields?: LogFields): void;
  child(bindings: { readonly module?: string; readonly component?: string }): StructuredLogger;
  flushDue(): void;
  flush(): void;
}

function serializeError(
  err: unknown,
  extraSecrets?: readonly string[],
): LogErrorPayload | undefined {
  if (!err) return undefined;
  if (err instanceof Error) {
    const rawDigest = (err as Error & { digest?: unknown }).digest;
    const digest = typeof rawDigest === 'string' ? rawDigest : undefined;
    return {
      name: err.name || 'Error',
      message: scrubLogText(err.message || '', extraSecrets),
      stack: err.stack ? scrubLogText(err.stack, extraSecrets) : undefined,
      digest,
    };
  }
  if (typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    const name = typeof obj['name'] === 'string' ? obj['name'] : 'Error';
    const message =
      typeof obj['message'] === 'string'
        ? scrubLogText(obj['message'], extraSecrets)
        : scrubLogText(String(err), extraSecrets);
    const stack =
      typeof obj['stack'] === 'string' ? scrubLogText(obj['stack'], extraSecrets) : undefined;
    const digest = typeof obj['digest'] === 'string' ? obj['digest'] : undefined;
    return { name, message, stack, digest };
  }
  return {
    name: 'Error',
    message: scrubLogText(String(err), extraSecrets),
  };
}

/** Форматирует `LogRecord` в строку JSON или человекочитаемый `pretty`. */
export function formatLogRecord(record: LogRecord, format: LogFormat): string {
  if (format === 'pretty') {
    const parts = [
      record.ts,
      record.level.toUpperCase().padEnd(5),
      `[${record.stream}]`,
      record.component ? `${record.module}/${record.component}` : record.module,
      record.event,
      record.correlation_id ? `cid=${record.correlation_id}` : '',
      record.route ? `route=${record.route}` : '',
      record.status !== undefined ? `status=${record.status}` : '',
      record.durationMs !== undefined ? `${record.durationMs}ms` : '',
      record.repeat_count !== undefined ? `repeat=${record.repeat_count}` : '',
      '-',
      record.message,
    ].filter(Boolean);
    return parts.join(' ');
  }
  return JSON.stringify(record);
}

interface SharedRuntime {
  readonly stream: LogStream;
  readonly service: string;
  readonly site: string;
  readonly level: LogLevel;
  readonly format: LogFormat;
  readonly extraSecrets?: readonly string[] | undefined;
  readonly getContext?: (() => LogContext | undefined) | undefined;
  readonly writer: (line: string, record: LogRecord) => void;
  readonly deduplicator: LogDeduplicator | null;
  readonly onRecord?: ((record: LogRecord) => void) | undefined;
  readonly now: () => number;
}

function defaultWriter(line: string, record: LogRecord): void {
  if (typeof console !== 'undefined') {
    if (record.level === 'error') console.error(line);
    else if (record.level === 'warn') console.warn(line);
    else console.log(line);
  }
}

function buildBoundLogger(
  runtime: SharedRuntime,
  moduleName: string,
  componentName?: string,
): StructuredLogger {
  function emitRecord(record: LogRecord): void {
    const line = formatLogRecord(record, runtime.format);
    runtime.writer(line, record);
  }

  function log(level: LogLevel, event: string, message: string, fields?: LogFields): void {
    if (LOG_LEVEL_ORDER[level] < LOG_LEVEL_ORDER[runtime.level]) return;
    const ctx = runtime.getContext?.();
    const correlationId = fields?.correlation_id ?? ctx?.correlation_id;
    const rawRoute = fields?.route ?? ctx?.route;
    const route = rawRoute
      ? sanitizeLogRoute(scrubLogText(rawRoute, runtime.extraSecrets))
      : undefined;
    const component = fields?.component ?? componentName;
    const cleanMessage = scrubLogText(message, runtime.extraSecrets);
    const cleanMeta =
      fields?.meta !== undefined
        ? (scrubLogValue(fields.meta, runtime.extraSecrets) as Readonly<Record<string, unknown>>)
        : undefined;
    const cleanError = serializeError(fields?.error, runtime.extraSecrets);

    const record: LogRecord = {
      ts: fields?.ts ?? new Date(runtime.now()).toISOString(),
      level,
      stream: runtime.stream,
      service: runtime.service,
      site: runtime.site,
      module: moduleName,
      ...(component ? { component } : {}),
      event,
      message: cleanMessage,
      ...(correlationId ? { correlation_id: correlationId } : {}),
      ...(route ? { route } : {}),
      ...(fields?.status !== undefined ? { status: fields.status } : {}),
      ...(fields?.durationMs !== undefined
        ? { durationMs: Math.round(fields.durationMs * 100) / 100 }
        : {}),
      ...(cleanError ? { error: cleanError } : {}),
      ...(cleanMeta && Object.keys(cleanMeta).length > 0 ? { meta: cleanMeta } : {}),
    };

    // Алерты (onRecord) получают каждую запись ДО дедупликации, чтобы шторм
    // одинаковых ошибок не зависал в бакете до истечения flushMs.
    runtime.onRecord?.(record);

    if (runtime.deduplicator) {
      const batch = runtime.deduplicator.ingest(record);
      for (const item of batch) emitRecord(item);
    } else {
      emitRecord(record);
    }
  }

  return {
    stream: runtime.stream,
    level: runtime.level,
    debug: (event, message, fields) => log('debug', event, message, fields),
    info: (event, message, fields) => log('info', event, message, fields),
    warn: (event, message, fields) => log('warn', event, message, fields),
    error: (event, message, fields) => log('error', event, message, fields),
    log,
    child(bindings) {
      return buildBoundLogger(
        runtime,
        bindings.module ?? moduleName,
        bindings.component ?? componentName,
      );
    },
    flushDue() {
      if (!runtime.deduplicator) return;
      const pending = runtime.deduplicator.flushDue();
      for (const item of pending) emitRecord(item);
    },
    flush() {
      if (!runtime.deduplicator) return;
      const pending = runtime.deduplicator.flushAll();
      for (const item of pending) emitRecord(item);
    },
  };
}

/** Создаёт структурированный leaf-логгер для заданного потока. */
export function createLogger(config: LoggerConfig): StructuredLogger {
  const now = config.now ?? (() => Date.now());
  const level = config.level ?? resolveStreamLogLevel(config.stream, config.env);
  const format = config.format ?? resolveLogFormat(config.env);
  const deduplicator =
    config.deduplicator === false
      ? null
      : (config.deduplicator ?? new LogDeduplicator({ ...config.dedupOptions, now }));

  const runtime: SharedRuntime = {
    stream: config.stream,
    service: config.service,
    site: config.site,
    level,
    format,
    extraSecrets: config.extraSecrets,
    getContext: config.getContext,
    writer: config.writer ?? defaultWriter,
    deduplicator,
    onRecord: config.onRecord,
    now,
  };

  return buildBoundLogger(runtime, config.module, config.component);
}
