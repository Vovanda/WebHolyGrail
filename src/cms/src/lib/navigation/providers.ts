import type { CollectionSlug } from 'payload';

import {
  buildParentTree,
  isModuleEnabled,
  renderHrefTemplate,
  type MenuItemDoc,
  type NavNode,
} from 'contracts';

import { site } from '../../site';
import { contextNavigationProviders } from './context-providers';
import { isPublicCollection } from './public-collections';
import type { NavigationContext, SiteNavigationProvider } from './types';

const DEFAULT_LIMIT = 20;
const SITEMAP_LIMIT = 5000;

function readString(doc: Record<string, unknown>, key: string): string {
  const val = doc[key];
  return typeof val === 'string' ? val.trim() : '';
}

function readRelationId(value: unknown): string | null {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (value && typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id;
    if (typeof id === 'string' || typeof id === 'number') return String(id);
  }
  return null;
}

function readUpdatedAt(doc: Record<string, unknown>): string | undefined {
  const val = doc['updatedAt'];
  return typeof val === 'string' && val.trim() ? val : undefined;
}

async function safeFind(
  ctx: NavigationContext,
  args: {
    readonly collection: string;
    readonly where?: Record<string, unknown>;
    readonly limit: number;
    readonly sort?: string;
    readonly depth?: number;
    readonly overrideAccess?: boolean;
  },
): Promise<Record<string, unknown>[]> {
  try {
    const result = await ctx.payload.find({
      collection: args.collection as CollectionSlug,
      ...(args.where ? { where: args.where as never } : {}),
      limit: args.limit,
      ...(args.sort ? { sort: args.sort } : {}),
      depth: args.depth ?? 0,
      overrideAccess: args.overrideAccess ?? true,
    });
    return (result.docs ?? []) as unknown as Record<string, unknown>[];
  } catch {
    return [];
  }
}

function registeredCollectionSlugs(ctx: NavigationContext): Set<string> {
  const list = ctx.payload.config?.collections ?? [];
  return new Set(list.map((col) => col.slug));
}

/** Универсальный декларативный источник из любой публичной коллекции сайта. */
export async function resolveCollectionSource(
  ctx: NavigationContext,
  item: MenuItemDoc,
): Promise<NavNode[]> {
  const slug = item.collectionSlug?.trim() ?? '';
  const labelField = item.labelField?.trim() ?? '';
  const hrefTemplate = item.hrefTemplate?.trim() ?? '';
  if (!slug || !labelField || !hrefTemplate) return [];

  if (!isPublicCollection(slug, registeredCollectionSlugs(ctx))) {
    return [];
  }

  const limit = Math.max(1, Math.min(100, item.limit ?? ctx.limit ?? DEFAULT_LIMIT));
  const docs = await safeFind(ctx, {
    collection: slug,
    limit,
    ...(item.sort?.trim() ? { sort: item.sort.trim() } : {}),
    depth: 0,
    // Защита доступа: декларативный источник читает только публично доступные записи.
    overrideAccess: false,
  });

  const toNode = (doc: Record<string, unknown>): Omit<NavNode, 'children'> | null => {
    const id = readRelationId(doc['id']);
    const label = readString(doc, labelField);
    const href = renderHrefTemplate(hrefTemplate, doc);
    if (!id || !label || !href) return null;
    const updatedAt = readUpdatedAt(doc);
    return {
      id: `col:${slug}:${id}`,
      label,
      href,
      ...(updatedAt ? { sitemap: { lastModified: updatedAt } } : {}),
    };
  };

  const parentField = item.parentField?.trim();
  if (parentField) {
    const validDocs = docs.filter((doc) => toNode(doc) !== null);
    return buildParentTree(validDocs, {
      idOf: (doc) => readRelationId(doc['id']) ?? '',
      parentIdOf: (doc) => readRelationId(doc[parentField]),
      toNode: (doc) => toNode(doc)!,
    });
  }

  const out: NavNode[] = [];
  for (const doc of docs) {
    const node = toNode(doc);
    if (node) out.push(node);
  }
  return out;
}

const builtInProviders: readonly SiteNavigationProvider[] = [
  {
    key: 'pages:all',
    scope: 'site',
    resolve: async (ctx) => {
      const docs = await safeFind(ctx, {
        collection: 'pages',
        where: { _status: { equals: 'published' } },
        limit: ctx.limit ?? SITEMAP_LIMIT,
        sort: 'slug',
      });
      const out: NavNode[] = [];
      for (const doc of docs) {
        const seo = doc['seo'] as { noindex?: boolean | null } | null | undefined;
        const slug = readString(doc, 'slug');
        const title = readString(doc, 'title') || slug || 'Главная';
        const href = !slug || slug === 'home' ? '/' : `/${slug}`;
        if (seo?.noindex === true) {
          // В sitemap передаём include: false, чтобы вырезать URL и из ручных ссылок Menus/mainNav.
          if (!ctx.item) {
            out.push({
              id: `page:${readRelationId(doc['id']) ?? slug}`,
              label: title,
              href,
              sitemap: { include: false },
            });
          }
          continue;
        }
        const updatedAt = readUpdatedAt(doc);
        out.push({
          id: `page:${readRelationId(doc['id']) ?? slug}`,
          label: title,
          href,
          sitemap: {
            priority: href === '/' ? 1 : 0.8,
            changeFrequency: 'weekly',
            ...(updatedAt ? { lastModified: updatedAt } : {}),
          },
        });
      }
      return out;
    },
  },
  {
    key: 'pages:prefix',
    scope: 'site',
    resolve: async (ctx) => {
      const rawPrefix = ctx.item?.prefix?.trim().replace(/^\/+/, '') ?? '';
      const docs = await safeFind(ctx, {
        collection: 'pages',
        where: {
          and: [
            { _status: { equals: 'published' } },
            ...(rawPrefix ? [{ slug: { like: rawPrefix } }] : []),
          ],
        },
        limit: ctx.item?.limit ?? ctx.limit ?? DEFAULT_LIMIT,
        sort: 'slug',
      });
      const out: NavNode[] = [];
      for (const doc of docs) {
        const slug = readString(doc, 'slug');
        if (!slug) continue;
        if (rawPrefix && !slug.startsWith(rawPrefix)) continue;
        const seo = doc['seo'] as { noindex?: boolean | null } | null | undefined;
        const title = readString(doc, 'title') || slug;
        const href = slug === 'home' ? '/' : `/${slug}`;
        const updatedAt = readUpdatedAt(doc);
        out.push({
          id: `page-prefix:${readRelationId(doc['id']) ?? slug}`,
          label: title,
          href,
          sitemap: {
            include: seo?.noindex !== true,
            priority: 0.8,
            ...(updatedAt ? { lastModified: updatedAt } : {}),
          },
        });
      }
      return out;
    },
  },
  {
    key: 'shop:sections',
    scope: 'site',
    module: 'shop',
    resolve: async (ctx) => {
      const docs = await safeFind(ctx, {
        collection: 'catalog-sections',
        limit: ctx.item?.limit ?? ctx.limit ?? 500,
        sort: 'title',
      });
      const valid = docs.filter((d) => readString(d, 'slug') && readString(d, 'title'));
      const tree = buildParentTree(valid, {
        idOf: (d) => readRelationId(d['id']) ?? '',
        parentIdOf: (d) => readRelationId(d['parent']),
        toNode: (d) => {
          const slug = readString(d, 'slug');
          const updatedAt = readUpdatedAt(d);
          return {
            id: `shop-section:${slug}`,
            label: readString(d, 'title'),
            href: `/shop/${slug}`,
            sitemap: {
              priority: 0.8,
              changeFrequency: 'weekly',
              ...(updatedAt ? { lastModified: updatedAt } : {}),
            },
          };
        },
      });
      return ctx.item
        ? tree
        : [
            {
              id: 'shop-root',
              label: 'Магазин',
              href: '/shop',
              sitemap: { priority: 0.9, changeFrequency: 'weekly' },
              ...(tree.length > 0 ? { children: tree } : {}),
            },
          ];
    },
  },
  {
    key: 'shop:offers',
    scope: 'site',
    module: 'shop',
    resolve: async (ctx) => {
      const docs = await safeFind(ctx, {
        collection: 'offers',
        where: { hasPage: { not_equals: false } },
        limit: ctx.limit ?? SITEMAP_LIMIT,
      });
      const out: NavNode[] = [];
      for (const doc of docs) {
        if (doc['hasPage'] === false) continue;
        const slug = readString(doc, 'slug');
        if (!slug) continue;
        const updatedAt = readUpdatedAt(doc);
        out.push({
          id: `shop-offer:${slug}`,
          label: readString(doc, 'title') || slug,
          href: `/shop/item/${slug}`,
          sitemap: {
            priority: 0.6,
            changeFrequency: 'weekly',
            ...(updatedAt ? { lastModified: updatedAt } : {}),
          },
        });
      }
      return out;
    },
  },
  {
    key: 'blog:threads',
    scope: 'site',
    module: 'blog',
    resolve: async (ctx) => {
      const docs = await safeFind(ctx, {
        collection: 'threads',
        where: { status: { equals: 'published' } },
        limit: ctx.item?.limit ?? ctx.limit ?? 200,
        sort: 'title',
      });
      const out: NavNode[] = [];
      for (const doc of docs) {
        if (doc['status'] !== undefined && doc['status'] !== 'published') continue;
        const slug = readString(doc, 'slug');
        if (!slug) continue;
        const updatedAt = readUpdatedAt(doc);
        out.push({
          id: `blog-thread:${slug}`,
          label: readString(doc, 'title') || slug,
          href: `/blog/thread/${slug}`,
          sitemap: {
            priority: 0.6,
            changeFrequency: 'weekly',
            ...(updatedAt ? { lastModified: updatedAt } : {}),
          },
        });
      }
      return out;
    },
  },
  {
    key: 'blog:tags',
    scope: 'site',
    module: 'blog',
    resolve: async (ctx) => {
      const docs = await safeFind(ctx, {
        collection: 'tags',
        limit: ctx.item?.limit ?? ctx.limit ?? 200,
        sort: 'label',
      });
      const out: NavNode[] = [];
      for (const doc of docs) {
        const slug = readString(doc, 'slug');
        if (!slug) continue;
        out.push({
          id: `blog-tag:${slug}`,
          label: readString(doc, 'label') || slug,
          href: `/blog/tag/${slug}`,
          sitemap: { priority: 0.5, changeFrequency: 'weekly' },
        });
      }
      return out;
    },
  },
  {
    key: 'blog:articles',
    scope: 'site',
    module: 'blog',
    resolve: async (ctx) => {
      const docs = await safeFind(ctx, {
        collection: 'articles',
        where: { status: { equals: 'published' } },
        limit: ctx.limit ?? 500,
        sort: '-updatedAt',
      });
      const published = docs.filter(
        (doc) => doc['status'] === undefined || doc['status'] === 'published',
      );
      if (published.length === 0) return [];
      const out: NavNode[] = [
        {
          id: 'blog-root',
          label: 'Блог',
          href: '/blog',
          sitemap: { priority: 0.9, changeFrequency: 'daily' },
        },
      ];
      for (const doc of published) {
        const slug = readString(doc, 'slug');
        if (!slug) continue;
        const updatedAt = readUpdatedAt(doc);
        out.push({
          id: `blog-article:${slug}`,
          label: readString(doc, 'title') || slug,
          href: `/blog/${slug}`,
          sitemap: {
            priority: 0.7,
            changeFrequency: 'monthly',
            ...(updatedAt ? { lastModified: updatedAt } : {}),
          },
        });
      }
      return out;
    },
  },
  {
    key: 'specialists:cities',
    scope: 'site',
    module: 'specialists',
    resolve: async (ctx) => {
      const docs = await safeFind(ctx, {
        collection: 'cities',
        limit: ctx.item?.limit ?? ctx.limit ?? 200,
        sort: 'name',
      });
      const out: NavNode[] = [];
      for (const doc of docs) {
        const slug = readString(doc, 'slug');
        if (!slug) continue;
        out.push({
          id: `city:${slug}`,
          label: readString(doc, 'name') || slug,
          href: `/specialists?city=${encodeURIComponent(slug)}`,
          sitemap: { include: false },
        });
      }
      return out;
    },
  },
  {
    key: 'specialists:profiles',
    scope: 'site',
    module: 'specialists',
    resolve: async (ctx) => {
      const docs = await safeFind(ctx, {
        collection: 'specialists',
        limit: ctx.limit ?? 500,
      });
      if (docs.length === 0) return [];
      const out: NavNode[] = [];
      for (const doc of docs) {
        const slug = readString(doc, 'slug');
        if (!slug) continue;
        const seo = doc['seo'] as { noindex?: boolean | null } | null | undefined;
        const label = readString(doc, 'fullName') || slug;
        const href = `/specialists/${slug}`;
        if (seo?.noindex === true) {
          if (!ctx.item) {
            out.push({
              id: `specialist:${slug}`,
              label,
              href,
              sitemap: { include: false },
            });
          }
          continue;
        }
        const updatedAt = readUpdatedAt(doc);
        out.push({
          id: `specialist:${slug}`,
          label,
          href,
          sitemap: {
            priority: 0.6,
            changeFrequency: 'weekly',
            ...(updatedAt ? { lastModified: updatedAt } : {}),
          },
        });
      }
      return out;
    },
  },
];

/** Все зарегистрированные провайдеры (ядро + контекст + доменные из `site.ts`). */
export function allNavigationProviders(): readonly SiteNavigationProvider[] {
  const custom =
    (site as { navigationProviders?: SiteNavigationProvider[] }).navigationProviders ?? [];
  return [...builtInProviders, ...contextNavigationProviders, ...custom];
}

/** Проверяет, активен ли провайдер при текущих флагах модулей. */
export function isProviderEnabled(
  provider: SiteNavigationProvider,
  toggles: Readonly<Record<string, boolean>>,
): boolean {
  if (!provider.module) return true;
  return isModuleEnabled(toggles, provider.module);
}
