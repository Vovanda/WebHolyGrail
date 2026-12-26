import type { Endpoint, PayloadRequest } from 'payload';

import {
  OBSERVABILITY_INGEST_MAX_BYTES,
  parseLogLevel,
  parseObservabilityIngestBatch,
  parseObservabilityRange,
  validateTelemetryRetentionPatch,
  type LogStream,
} from 'contracts';

import { isAdmin, isEditor } from '../lib/access/editors';
import {
  CMS_REQUEST_ID_HEADER,
  cmsLogger,
  resolveCmsRequestId,
} from '../lib/observability/cms-logger';
import { probePayloadCmsHealth } from '../lib/observability/health-probe';
import {
  TELEMETRY_INGEST_HEADER,
  verifyTelemetryIngestKey,
} from '../lib/observability/ingest-auth';
import { getTelemetryStore } from '../lib/observability/telemetry-store';

/**
 * HTTP-ручки встроенного дашборда наблюдаемости (R11, ADR-009):
 * - `POST /api/observability/ingest` — внутренний приём батчей от `client` по ключу;
 * - `GET  /api/observability/summary` — сводка здоровья, CWV, воронки и графиков (`editorsOnly`);
 * - `GET  /api/observability/events` — лента сырых логов и ошибок с фильтрами (`editorsOnly`);
 * - `PATCH /api/observability/config` — настройки сроков хранения и внешних ссылок (`adminsOnly`);
 * - `POST /api/observability/prune` — ручная очистка по политике хранения (`adminsOnly`).
 */

const CONFIG_MAX_BYTES = 8 * 1024;

function jsonReply(body: unknown, status: number, requestId: string): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store, max-age=0',
      [CMS_REQUEST_ID_HEADER]: requestId,
    },
  });
}

function parseStreamParam(raw: string | null): LogStream | 'all' {
  if (raw === 'client-ux' || raw === 'client-ssr' || raw === 'cms') return raw;
  return 'all';
}

function getSearchParams(req: PayloadRequest): URLSearchParams {
  try {
    if (req.url) return new URL(req.url, 'http://localhost').searchParams;
  } catch {
    /* ignore malformed url */
  }
  return new URLSearchParams();
}

/**
 * Потоковое чтение тела с жёстким обрывом после `maxBytes` (защита от OOM DoS
 * при chunked или поддельном `Content-Length`).
 */
async function readBodyWithLimit(
  req: PayloadRequest,
  maxBytes: number,
): Promise<
  { readonly ok: true; readonly text: string } | { readonly ok: false; readonly status: 400 | 413 }
> {
  const contentLength = Number(req.headers.get('content-length') ?? 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return { ok: false, status: 413 };
  }

  const stream = req.body as ReadableStream<Uint8Array> | null | undefined;
  if (stream && typeof stream.getReader === 'function') {
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          return { ok: false, status: 413 };
        }
        chunks.push(value);
      }
    } catch {
      return { ok: false, status: 400 };
    } finally {
      reader.releaseLock();
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { ok: true, text: new TextDecoder().decode(merged) };
  }

  const text = await req.text?.().catch(() => null);
  if (typeof text !== 'string') return { ok: false, status: 400 };
  if (Buffer.byteLength(text, 'utf8') > maxBytes) return { ok: false, status: 413 };
  return { ok: true, text };
}

export const observabilityIngestEndpoint: Endpoint = {
  path: '/observability/ingest',
  method: 'post',
  handler: async (req) => {
    const requestId = resolveCmsRequestId(req.headers);
    const providedKey = req.headers.get(TELEMETRY_INGEST_HEADER);
    if (!verifyTelemetryIngestKey(providedKey)) {
      return jsonReply({ error: 'forbidden' }, 403, requestId);
    }

    const bodyRes = await readBodyWithLimit(req, OBSERVABILITY_INGEST_MAX_BYTES);
    if (!bodyRes.ok) {
      return jsonReply(
        { error: bodyRes.status === 413 ? 'payload too large' : 'invalid body' },
        bodyRes.status,
        requestId,
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(bodyRes.text);
    } catch {
      return jsonReply({ error: 'invalid JSON' }, 400, requestId);
    }

    const batch = parseObservabilityIngestBatch(parsed);
    if (!batch.ok) {
      return jsonReply({ error: batch.error }, 400, requestId);
    }

    const store = getTelemetryStore();
    if (!store) {
      return jsonReply({ error: 'telemetry storage unavailable' }, 503, requestId);
    }

    try {
      const accepted = store.recordMany(batch.records);
      return jsonReply({ ok: true, accepted }, 202, requestId);
    } catch {
      return jsonReply({ error: 'telemetry storage write failed' }, 503, requestId);
    }
  },
};

export const observabilitySummaryEndpoint: Endpoint = {
  path: '/observability/summary',
  method: 'get',
  handler: async (req) => {
    const requestId = resolveCmsRequestId(req.headers);
    if (!isEditor(req.user)) {
      return jsonReply({ error: 'unauthorized' }, req.user ? 403 : 401, requestId);
    }

    const store = getTelemetryStore();
    if (!store) {
      return jsonReply({ error: 'telemetry storage unavailable' }, 503, requestId);
    }

    const sp = getSearchParams(req);
    const range = parseObservabilityRange(sp.get('range'), '7d');
    const health = await probePayloadCmsHealth(req.payload);

    try {
      const summary = store.getSummary(range, health);
      return jsonReply(summary, 200, requestId);
    } catch {
      return jsonReply({ error: 'telemetry storage read failed' }, 503, requestId);
    }
  },
};

export const observabilityEventsEndpoint: Endpoint = {
  path: '/observability/events',
  method: 'get',
  handler: async (req) => {
    const requestId = resolveCmsRequestId(req.headers);
    if (!isEditor(req.user)) {
      return jsonReply({ error: 'unauthorized' }, req.user ? 403 : 401, requestId);
    }

    const store = getTelemetryStore();
    if (!store) {
      return jsonReply({ error: 'telemetry storage unavailable' }, 503, requestId);
    }

    const sp = getSearchParams(req);
    const range = parseObservabilityRange(sp.get('range'), '7d');
    const stream = parseStreamParam(sp.get('stream'));
    const rawLevel = sp.get('level');
    const level = rawLevel && rawLevel !== 'all' ? (parseLogLevel(rawLevel) ?? 'all') : 'all';
    const q = sp.get('q') ?? undefined;
    const rawLimit = Number(sp.get('limit') ?? 80);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 80;

    try {
      const result = store.queryEvents({ range, stream, level, q, limit });
      return jsonReply(result, 200, requestId);
    } catch {
      return jsonReply({ error: 'telemetry storage read failed' }, 503, requestId);
    }
  },
};

export const observabilityConfigEndpoint: Endpoint = {
  path: '/observability/config',
  method: 'patch',
  handler: async (req) => {
    const requestId = resolveCmsRequestId(req.headers);
    if (!isAdmin(req.user)) {
      return jsonReply({ error: 'forbidden' }, req.user ? 403 : 401, requestId);
    }

    const store = getTelemetryStore();
    if (!store) {
      return jsonReply({ error: 'telemetry storage unavailable' }, 503, requestId);
    }

    const bodyRes = await readBodyWithLimit(req, CONFIG_MAX_BYTES);
    if (!bodyRes.ok) {
      return jsonReply(
        { error: bodyRes.status === 413 ? 'payload too large' : 'invalid body' },
        bodyRes.status,
        requestId,
      );
    }

    let payloadBody: unknown;
    try {
      payloadBody = JSON.parse(bodyRes.text);
    } catch {
      return jsonReply({ error: 'invalid JSON' }, 400, requestId);
    }

    const validation = validateTelemetryRetentionPatch(payloadBody);
    if (!validation.ok) {
      return jsonReply({ error: validation.error }, 400, requestId);
    }

    try {
      const config = store.updateConfig(validation.patch);
      cmsLogger
        .child({ module: 'observability' })
        .info('observability_config_update', 'Telemetry retention config updated', {
          correlation_id: requestId,
          route: '/api/observability/config',
          meta: {
            rawRetentionDays: config.rawRetentionDays,
            dailyRetentionDays: config.dailyRetentionDays,
            maxDbMb: config.maxDbMb,
          },
        });
      return jsonReply({ ok: true, config }, 200, requestId);
    } catch {
      return jsonReply({ error: 'telemetry storage write failed' }, 503, requestId);
    }
  },
};

export const observabilityPruneEndpoint: Endpoint = {
  path: '/observability/prune',
  method: 'post',
  handler: async (req) => {
    const requestId = resolveCmsRequestId(req.headers);
    if (!isAdmin(req.user)) {
      return jsonReply({ error: 'forbidden' }, req.user ? 403 : 401, requestId);
    }

    const store = getTelemetryStore();
    if (!store) {
      return jsonReply({ error: 'telemetry storage unavailable' }, 503, requestId);
    }

    try {
      const report = store.prune();
      cmsLogger
        .child({ module: 'observability' })
        .info('observability_manual_prune', 'Manual telemetry prune completed', {
          correlation_id: requestId,
          route: '/api/observability/prune',
          meta: {
            deletedRawByAge: report.deletedRawByAge,
            deletedDailyByAge: report.deletedDailyByAge,
            deletedRawBySize: report.deletedRawBySize,
          },
        });
      return jsonReply({ ok: true, report }, 200, requestId);
    } catch {
      return jsonReply({ error: 'telemetry storage prune failed' }, 503, requestId);
    }
  },
};

export const observabilityEndpoints: readonly Endpoint[] = [
  observabilityIngestEndpoint,
  observabilitySummaryEndpoint,
  observabilityEventsEndpoint,
  observabilityConfigEndpoint,
  observabilityPruneEndpoint,
];
