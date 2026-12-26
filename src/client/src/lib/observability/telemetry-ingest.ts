import {
  TELEMETRY_MAX_BODY_BYTES,
  createWindowRateLimiter,
  isValidRequestId,
  parseTelemetryBatch,
  type StructuredLogger,
  type WindowRateLimiter,
} from 'contracts';

/**
 * Чистый обработчик приёма клиентской телеметрии `POST /internal/telemetry` (R11, ADR-009).
 *
 * @remarks
 * Проверяет same-origin, допустимый Content-Type (`application/json` или `text/plain`
 * для `navigator.sendBeacon`), лимит тела (32 КБ), rate-limit по IP и валидность
 * батча, после чего пишет каждое событие в отдельный поток `client-ux`.
 */

export interface TelemetryIngestInput {
  readonly rawBody: string;
  readonly contentType: string | null;
  readonly origin: string | null;
  readonly host: string | null;
  readonly ip: string;
  readonly requestId: string;
}

export interface TelemetryIngestOutput {
  readonly status: number;
  readonly body: Readonly<Record<string, unknown>>;
  readonly headers?: Readonly<Record<string, string>> | undefined;
}

export interface TelemetryIngestDeps {
  readonly limiter?: WindowRateLimiter | undefined;
  readonly logger?: StructuredLogger | undefined;
}

const defaultLimiter = createWindowRateLimiter({
  limit: 60,
  windowMs: 60_000,
  maxKeys: 10_000,
});

function isSameOrigin(origin: string | null, host: string | null): boolean {
  if (!origin) return true;
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function isAllowedContentType(contentType: string | null): boolean {
  if (!contentType) return true;
  const lower = contentType.toLowerCase();
  return lower.includes('application/json') || lower.includes('text/plain');
}

export function ingestTelemetryPayload(
  input: TelemetryIngestInput,
  deps?: TelemetryIngestDeps,
): TelemetryIngestOutput {
  if (!isSameOrigin(input.origin, input.host)) {
    return { status: 403, body: { error: 'forbidden origin' } };
  }

  if (!isAllowedContentType(input.contentType)) {
    return { status: 415, body: { error: 'unsupported media type' } };
  }

  const byteLength = new TextEncoder().encode(input.rawBody).byteLength;
  if (byteLength > TELEMETRY_MAX_BODY_BYTES) {
    return { status: 413, body: { error: 'payload too large' } };
  }

  const limiter = deps?.limiter ?? defaultLimiter;
  const limitRes = limiter.take(input.ip || 'unknown');
  if (!limitRes.allowed) {
    return {
      status: 429,
      body: { error: 'rate limit exceeded' },
      headers: { 'retry-after': String(limitRes.retryAfterSeconds) },
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(input.rawBody);
  } catch {
    return { status: 400, body: { error: 'invalid JSON' } };
  }

  const batch = parseTelemetryBatch(parsedJson);
  if (!batch.ok) {
    return { status: 400, body: { error: batch.error } };
  }

  const logger = deps?.logger;
  if (logger) {
    for (const ev of batch.events) {
      const bound = logger.child({
        module: ev.module,
        ...(ev.component ? { component: ev.component } : {}),
      });
      bound.log(ev.level, ev.event, ev.message, {
        correlation_id: isValidRequestId(ev.correlation_id) ? ev.correlation_id : input.requestId,
        route: ev.route,
        status: ev.status,
        durationMs: ev.durationMs,
        ts: ev.ts,
        meta: ev.meta,
      });
    }
  }

  return {
    status: 202,
    body: { ok: true, accepted: batch.events.length },
  };
}
