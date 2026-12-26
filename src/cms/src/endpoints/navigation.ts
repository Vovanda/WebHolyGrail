import type { Endpoint } from 'payload';

import { resolveSiteNavigation, resolveSiteSitemap } from '../lib/navigation/resolve';
import {
  CMS_REQUEST_ID_HEADER,
  cmsLogger,
  resolveCmsRequestId,
} from '../lib/observability/cms-logger';

const NAV_SLOW_MS = 300;
const navLog = cmsLogger.child({ module: 'navigation' });

function jsonResponse(body: unknown, cacheControl: string, requestId: string): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': cacheControl,
      [CMS_REQUEST_ID_HEADER]: requestId,
    },
  });
}

/**
 * Вычисленные слоты навигации (шапка, боковое меню, подвал) для конкретного маршрута.
 */
export const navigationSlotsEndpoint: Endpoint = {
  path: '/navigation/slots',
  method: 'get',
  handler: async (req) => {
    const requestId = resolveCmsRequestId(req.headers);
    const url = new URL(req.url ?? 'http://localhost', 'http://localhost');
    const pathname = url.searchParams.get('path') ?? '/';
    const startedAt = Date.now();
    const resolved = await resolveSiteNavigation({ payload: req.payload, pathname });
    const durationMs = Date.now() - startedAt;
    if (durationMs > NAV_SLOW_MS) {
      navLog.warn(
        'navigation_slow_resolve',
        `resolveSiteNavigation(${pathname}) took ${durationMs}ms`,
        {
          correlation_id: requestId,
          route: pathname,
          durationMs,
        },
      );
    }
    return jsonResponse(resolved, 'public, max-age=15, stale-while-revalidate=60', requestId);
  },
};

/**
 * Канонические публичные URL для генератора `/sitemap.xml`.
 */
export const navigationSitemapEndpoint: Endpoint = {
  path: '/navigation/sitemap',
  method: 'get',
  handler: async (req) => {
    const requestId = resolveCmsRequestId(req.headers);
    const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(
      /\/+$/,
      '',
    );
    const entries = await resolveSiteSitemap({ payload: req.payload, baseUrl });
    return jsonResponse({ entries }, 'public, max-age=60, stale-while-revalidate=300', requestId);
  },
};
