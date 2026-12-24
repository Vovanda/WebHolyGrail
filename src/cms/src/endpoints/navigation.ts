import type { Endpoint } from 'payload';

import { resolveSiteNavigation, resolveSiteSitemap } from '../lib/navigation/resolve';

function jsonResponse(body: unknown, cacheControl: string): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': cacheControl,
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
    const url = new URL(req.url ?? 'http://localhost', 'http://localhost');
    const pathname = url.searchParams.get('path') ?? '/';
    const resolved = await resolveSiteNavigation({ payload: req.payload, pathname });
    return jsonResponse(resolved, 'public, max-age=15, stale-while-revalidate=60');
  },
};

/**
 * Канонические публичные URL для генератора `/sitemap.xml`.
 */
export const navigationSitemapEndpoint: Endpoint = {
  path: '/navigation/sitemap',
  method: 'get',
  handler: async (req) => {
    const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(
      /\/+$/,
      '',
    );
    const entries = await resolveSiteSitemap({ payload: req.payload, baseUrl });
    return jsonResponse({ entries }, 'public, max-age=60, stale-while-revalidate=300');
  },
};
