/**
 * GET /api/health — runtime info о контейнере client.
 *
 * Что важно:
 *   - `sha` берётся из `process.env.BUILD_SHA` который вшит в image **во время build**
 *     через Dockerfile ARG. То есть это SHA того commit'а, из которого реально
 *     собран этот image — а НЕ commit что триггернул workflow (они могут разойтись
 *     при concurrency rerun / manual deploy).
 *   - `color` приходит из runtime env (compose COLOR=blue|green) — какой цвет сейчас запущен.
 *
 * Не отдаём секреты. Используется как:
 *   - healthcheck endpoint в compose
 *   - smoke check after deploy: `curl https://<your-domain>/api/health | jq .sha`
 *   - debug: which build + which colour is actually live
 */

import type { NextRequest } from 'next/server';

import { collectClientHealth } from '@/lib/observability/health';
import { REQUEST_ID_HEADER } from '@/lib/pathname-header';
import { resolveRequestId } from '@/lib/observability/server-logger';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request?: NextRequest) {
  const requestId = resolveRequestId(request?.headers);
  const strict = request?.nextUrl?.searchParams.get('strict') === '1';
  const report = await collectClientHealth();
  const httpStatus = strict && report.status !== 'ok' ? 503 : 200;

  return Response.json(report, {
    status: httpStatus,
    headers: {
      'cache-control': 'no-store, max-age=0',
      [REQUEST_ID_HEADER]: requestId,
    },
  });
}
