import type { MetadataRoute } from 'next';
import { collectSitemapEntries, type NavNode } from 'contracts';

import { getSitemapEntries, listAllPages } from '@/lib/api-client';
import { resolveRuntimeSiteUrl } from '@/lib/seo';

/**
 * `/sitemap.xml` — единый sitemap из реестра провайдеров навигации CMS.
 *
 * @remarks
 * Основной источник — `GET /api/navigation/sitemap`, который собирает URL
 * со всех активных `scope: 'site'` провайдеров (`pages`, `shop`, `blog`,
 * `specialists`, доменные провайдеры из `site.ts`) и назначенных `Menus`,
 * исключая `noindex`, `#`-якоря, внешние ссылки и выключенные модули.
 *
 * Если CMS временно недоступна или старше этой версии — безопасный fallback
 * на `listAllPages()` с той же фильтрацией через `collectSitemapEntries`.
 */
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = resolveRuntimeSiteUrl('http://localhost:3000');
  const now = new Date();

  const fromCms = await getSitemapEntries().catch(() => null);
  if (fromCms && fromCms.length > 0) {
    return fromCms.map((entry) => ({
      url: entry.url,
      lastModified: entry.lastModified ? new Date(entry.lastModified) : now,
      changeFrequency: entry.changeFrequency ?? 'weekly',
      priority: entry.priority ?? 0.8,
    }));
  }

  const pages = await listAllPages().catch(() => []);
  const nodes: NavNode[] = [
    { id: 'root', label: 'Главная', href: '/', sitemap: { priority: 1 } },
    ...pages.map((page) => ({
      id: `page:${page.slug}`,
      label: page.slug,
      href: !page.slug || page.slug === 'home' ? '/' : `/${page.slug}`,
      sitemap: {
        include: page.seo?.noindex !== true,
        priority: !page.slug || page.slug === 'home' ? 1 : 0.8,
        ...(page.updatedAt ? { lastModified: page.updatedAt } : {}),
      },
    })),
  ];

  return collectSitemapEntries(nodes, baseUrl).map((entry) => ({
    url: entry.url,
    lastModified: entry.lastModified ? new Date(entry.lastModified) : now,
    changeFrequency: entry.changeFrequency ?? 'weekly',
    priority: entry.priority ?? 0.8,
  }));
}
