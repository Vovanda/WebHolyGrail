import { HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import type { Endpoint } from 'payload';

import {
  CMS_REQUEST_ID_HEADER,
  cmsLogger,
  resolveCmsRequestId,
} from '../lib/observability/cms-logger';
import { CMS_HEALTH_TIMEOUT_MS, collectCmsHealth } from '../lib/observability/health';

/**
 * GET /api/health — покомпонентная проверка здоровья CMS (`sqlite`, `s3`, `mail`, <= 1s).
 */

let cachedS3: S3Client | null = null;

function getS3Client(): S3Client | null {
  const bucket = process.env['S3_BUCKET']?.trim();
  const accessKeyId = process.env['S3_ACCESS_KEY_ID']?.trim();
  const secretAccessKey = process.env['S3_SECRET_ACCESS_KEY']?.trim();
  if (!bucket || !accessKeyId || !secretAccessKey) return null;
  if (!cachedS3) {
    const endpoint = process.env['S3_ENDPOINT']?.trim();
    cachedS3 = new S3Client({
      ...(endpoint ? { endpoint } : {}),
      region: process.env['S3_REGION']?.trim() || 'ru-1',
      credentials: { accessKeyId, secretAccessKey },
      forcePathStyle: true,
    });
  }
  return cachedS3;
}

export const healthEndpoint: Endpoint = {
  path: '/health',
  method: 'get',
  handler: async (req) => {
    const requestId = resolveCmsRequestId(req.headers);
    const s3 = getS3Client();
    const bucket = process.env['S3_BUCKET']?.trim();

    const report = await collectCmsHealth({
      checkSqlite: async () => {
        const db = req.payload.db as unknown as {
          client?: { execute?: (sql: string) => Promise<unknown> };
        };
        if (typeof db?.client?.execute === 'function') {
          await db.client.execute('SELECT 1');
          return;
        }
        await req.payload.find({ collection: 'pages', limit: 1, depth: 0 });
      },
      checkS3: bucket
        ? async () => {
            if (!s3) throw new Error('missing credentials');
            await s3.send(new HeadBucketCommand({ Bucket: bucket }), {
              abortSignal: AbortSignal.timeout(CMS_HEALTH_TIMEOUT_MS),
            });
          }
        : undefined,
    });

    if (report.status !== 'ok') {
      cmsLogger
        .child({ module: 'health' })
        .warn('health_degraded', `CMS health status is ${report.status}`, {
          correlation_id: requestId,
          route: '/api/health',
          status: report.ok ? 200 : 503,
          meta: { components: report.components },
        });
    }

    return new Response(JSON.stringify(report), {
      status: report.ok ? 200 : 503,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store, max-age=0',
        [CMS_REQUEST_ID_HEADER]: requestId,
      },
    });
  },
};
