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

export interface TelemetryPreconditionsInput {
  readonly contentType: string | null;
  readonly contentLength: string | null;
  readonly origin: string | null;
  readonly referer?: string | null | undefined;
  readonly host: string | null;
  readonly forwardedHost?: string | null | undefined;
  readonly siteUrl?: string | null | undefined;
  readonly ip: string;
}

export interface TelemetryIngestInput extends TelemetryPreconditionsInput {
  readonly rawBody: string;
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

const parsedRateLimit = Number(process.env['WHG_TELEMETRY_RATE_LIMIT'] ?? 180);
const defaultLimiter = createWindowRateLimiter({
  limit:
    Number.isFinite(parsedRateLimit) && parsedRateLimit >= 10 ? Math.round(parsedRateLimit) : 180,
  windowMs: 60_000,
  maxKeys: 10_000,
});

function allowedHosts(input: TelemetryPreconditionsInput): Set<string> {
  const hosts = new Set<string>();
  const addHost = (raw: string | null | undefined) => {
    const first = raw?.split(',')[0]?.trim().toLowerCase();
    if (first) hosts.add(first);
  };
  addHost(input.host);
  addHost(input.forwardedHost);
  if (input.siteUrl) {
    try {
      hosts.add(new URL(input.siteUrl).host.toLowerCase());
    } catch {
      /* ignore invalid siteUrl */
    }
  }
  return hosts;
}

function isSameOrigin(input: TelemetryPreconditionsInput): boolean {
  const source = input.origin?.trim() || input.referer?.trim();
  if (!source) return false;
  const hosts = allowedHosts(input);
  if (hosts.size === 0) return false;
  try {
    return hosts.has(new URL(source).host.toLowerCase());
  } catch {
    return false;
  }
}

function isAllowedContentType(contentType: string | null): boolean {
  if (!contentType) return true;
  const lower = contentType.toLowerCase();
  return lower.includes('application/json') || lower.includes('text/plain');
}

/**
 * Проверяет origin/referer, Content-Type, Content-Length и rate-limit ДО чтения
 * тела запроса (защита от OOM DoS при большом chunked/Content-Length теле).
 */
export function checkTelemetryPreconditions(
  input: TelemetryPreconditionsInput,
  deps?: TelemetryIngestDeps,
): TelemetryIngestOutput | null {
  if (!isSameOrigin(input)) {
    return { status: 403, body: { error: 'forbidden origin' } };
  }

  if (!isAllowedContentType(input.contentType)) {
    return { status: 415, body: { error: 'unsupported media type' } };
  }

  if (input.contentLength) {
    const declared = Number(input.contentLength);
    if (Number.isFinite(declared) && declared > TELEMETRY_MAX_BODY_BYTES) {
      return { status: 413, body: { error: 'payload too large' } };
    }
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

  return null;
}

/** Валидирует уже прочитанное тело (<= 32 КБ) и пишет события в `client-ux`. */
export function ingestTelemetryBody(
  rawBody: string,
  requestId: string,
  deps?: TelemetryIngestDeps,
): TelemetryIngestOutput {
  const byteLength = new TextEncoder().encode(rawBody).byteLength;
  if (byteLength > TELEMETRY_MAX_BODY_BYTES) {
    return { status: 413, body: { error: 'payload too large' } };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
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
      // Серверный ts ставит сам logger — клиентскому ts из браузера не доверяем.
      bound.log(ev.level, ev.event, ev.message, {
        correlation_id: isValidRequestId(ev.correlation_id) ? ev.correlation_id : requestId,
        route: ev.route,
        status: ev.status,
        durationMs: ev.durationMs,
        meta: ev.meta,
      });
    }
  }

  return {
    status: 202,
    body: { ok: true, accepted: batch.events.length },
  };
}

/** Комбинированный вход (preconditions + body) для unit-тестов без HTTP. */
export function ingestTelemetryPayload(
  input: TelemetryIngestInput,
  deps?: TelemetryIngestDeps,
): TelemetryIngestOutput {
  const rejected = checkTelemetryPreconditions(input, deps);
  if (rejected) return rejected;
  return ingestTelemetryBody(input.rawBody, input.requestId, deps);
}
