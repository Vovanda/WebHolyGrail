import type { Endpoint } from 'payload';

import {
  CMS_REQUEST_ID_HEADER,
  cmsLogger,
  resolveCmsRequestId,
} from '../lib/observability/cms-logger';
import { probePayloadCmsHealth } from '../lib/observability/health-probe';

/**
 * GET /api/health — покомпонентная проверка здоровья CMS (`sqlite`, `s3`, `mail`, <= 1s).
 */
export const healthEndpoint: Endpoint = {
  path: '/health',
  method: 'get',
  handler: async (req) => {
    const requestId = resolveCmsRequestId(req.headers);
    const report = await probePayloadCmsHealth(req.payload);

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
