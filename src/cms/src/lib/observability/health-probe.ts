import { HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import type { Payload } from 'payload';

import type { CmsHealthReport } from 'contracts';

import { CMS_HEALTH_TIMEOUT_MS, collectCmsHealth } from './health';

/**
 * Общая серверная проверка здоровья CMS (`sqlite`, `s3`, `mail`), переиспользуемая
 * в `GET /api/health` и `GET /api/observability/summary` без дублирования `S3Client`.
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

export async function probePayloadCmsHealth(payload: Payload): Promise<CmsHealthReport> {
  const s3 = getS3Client();
  const bucket = process.env['S3_BUCKET']?.trim();

  return collectCmsHealth({
    checkSqlite: async () => {
      const db = payload.db as unknown as {
        client?: { execute?: (sql: string) => Promise<unknown> };
      };
      if (typeof db?.client?.execute === 'function') {
        await db.client.execute('SELECT 1');
        return;
      }
      await payload.find({ collection: 'pages', limit: 1, depth: 0 });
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
}
