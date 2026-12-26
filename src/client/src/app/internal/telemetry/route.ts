import type { NextRequest } from 'next/server';
import { TELEMETRY_MAX_BODY_BYTES } from 'contracts';

import { visitorIp } from '@/lib/forwarded-for';
import { REQUEST_ID_HEADER } from '@/lib/pathname-header';
import { resolveRequestId, uxIngestLogger } from '@/lib/observability/server-logger';
import {
  checkTelemetryPreconditions,
  ingestTelemetryBody,
} from '@/lib/observability/telemetry-ingest';

/**
 * POST /internal/telemetry — приём клиентской телеметрии `client-ux` (ADR-009, R11/R15).
 *
 * @remarks
 * Проверяет origin/referer, Content-Type, Content-Length и rate-limit ДО чтения тела,
 * затем читает поток с жёстким обрывом после 32 КБ (защита от OOM DoS).
 */

export const dynamic = 'force-dynamic';

async function readStreamWithLimit(
  stream: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<{ readonly ok: true; readonly text: string } | { readonly ok: false }> {
  if (!stream) return { ok: true, text: '' };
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
        return { ok: false };
      }
      chunks.push(value);
    }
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

export async function POST(request: NextRequest) {
  const requestId = resolveRequestId(request.headers);
  const reply = (
    status: number,
    body: Readonly<Record<string, unknown>>,
    extraHeaders?: Readonly<Record<string, string>>,
  ) =>
    Response.json(body, {
      status,
      headers: {
        'cache-control': 'no-store, max-age=0',
        [REQUEST_ID_HEADER]: requestId,
        ...(extraHeaders ?? {}),
      },
    });

  const rejected = checkTelemetryPreconditions({
    contentType: request.headers.get('content-type'),
    contentLength: request.headers.get('content-length'),
    origin: request.headers.get('origin'),
    referer: request.headers.get('referer'),
    host: request.headers.get('host'),
    forwardedHost: request.headers.get('x-forwarded-host'),
    siteUrl: process.env['NEXT_PUBLIC_SITE_URL'],
    ip: visitorIp(request) ?? 'unknown',
  });
  if (rejected) return reply(rejected.status, rejected.body, rejected.headers);

  const bodyRes = await readStreamWithLimit(request.body, TELEMETRY_MAX_BODY_BYTES);
  if (!bodyRes.ok) return reply(413, { error: 'payload too large' });

  const result = ingestTelemetryBody(bodyRes.text, requestId, { logger: uxIngestLogger });
  return reply(result.status, result.body, result.headers);
}
