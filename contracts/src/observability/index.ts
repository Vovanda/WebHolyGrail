export {
  DEFAULT_ALERT_RULES,
  LOG_LEVEL_ORDER,
  LOG_STREAMS,
  TELEMETRY_MAX_BODY_BYTES,
  TELEMETRY_MAX_EVENTS_PER_BATCH,
  isValidRequestId,
  parseLogLevel,
  parseTelemetryBatch,
  resolveLogFormat,
  resolveStreamLogLevel,
} from './types';
export type {
  AlertEvent,
  AlertMatchCriteria,
  AlertRule,
  AlertSeverity,
  CmsHealthReport,
  ComponentHealthReport,
  HealthCheckResult,
  HealthComponentStatus,
  LogErrorPayload,
  LogFormat,
  LogLevel,
  LogRecord,
  LogStream,
  OverallHealthStatus,
  TelemetryBatchParseResult,
  TelemetryEventInput,
} from './types';

export {
  REDACTED_VALUE,
  collectEnvSecrets,
  isSensitiveLogKey,
  sanitizeLogRoute,
  scrubLogText,
  scrubLogValue,
} from './redact';

export { LogDeduplicator, normalizeLogSignature } from './dedup';
export type { LogDeduplicatorOptions } from './dedup';

export { LogAlertEngine } from './alerts';
export type { LogAlertEngineOptions } from './alerts';

export {
  dispatchAlert,
  formatAlertMessage,
  hasAlertSinkConfigured,
  readAlertSinkConfig,
} from './alert-sink';
export type { AlertSinkConfig } from './alert-sink';

export { createWindowRateLimiter } from './rate-limit';
export type { WindowRateLimitResult, WindowRateLimitRule, WindowRateLimiter } from './rate-limit';

export { createLogger, formatLogRecord } from './logger';
export type { LogContext, LogFields, LoggerConfig, StructuredLogger } from './logger';

export {
  DEFAULT_TELEMETRY_RETENTION_CONFIG,
  OBSERVABILITY_INGEST_MAX_BYTES,
  OBSERVABILITY_INGEST_MAX_RECORDS,
  OBSERVABILITY_RANGES,
  TELEMETRY_RETENTION_LIMITS,
  classifyWebVital,
  parseObservabilityIngestBatch,
  parseObservabilityRange,
  rangeToDays,
  rangeToMs,
  validateTelemetryRetentionPatch,
} from './dashboard';
export type {
  DailySeriesPoint,
  EmptySearchEntry,
  FunnelCounter,
  ObservabilityEventRow,
  ObservabilityEventsResponse,
  ObservabilityIngestParseResult,
  ObservabilityIngestRecord,
  ObservabilityRange,
  ObservabilitySummaryResponse,
  SlowRouteSummary,
  TelemetryPruneReport,
  TelemetryRetentionConfig,
  TelemetryRetentionPatch,
  TelemetryRetentionPatchResult,
  TelemetryStorageStats,
  WebVitalMetricSummary,
  WebVitalRating,
} from './dashboard';
