import type { NextRequest } from 'next/server';

import { visitorIp } from '@/lib/forwarded-for';
import { REQUEST_ID_HEADER } from '@/lib/pathname-header';
import { resolveRequestId, uxIngestLogger } from '@/lib/observability/server-logger';
import { ingestTelemetryPayload } from '@/lib/observability/telemetry-ingest';

/**
 * POST /internal/telemetry — приём клиентской телеметрии `client-ux` (ADR-009, R11/R15).
 *
 * @remarks
 * Вся валидация, same-origin, лимит размера и rate-limit живут в
 * `lib/observability/telemetry-ingest.ts` и проверяются без сети.
 */

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const requestId = resolveRequestId(request.headers);
  const rawBody = await request.text().catch(() => '');

  const result = ingestTelemetryPayload(
    {
      rawBody,
      contentType: request.headers.get('content-type'),
      origin: request.headers.get('origin'),
      host: request.headers.get('host'),
      ip: visitorIp(request) ?? 'unknown',
      requestId,
    },
    { logger: uxIngestLogger },
  );

  return Response.json(result.body, {
    status: result.status,
    headers: {
      'cache-control': 'no-store, max-age=0',
      [REQUEST_ID_HEADER]: requestId,
      ...(result.headers ?? {}),
    },
  });
}
