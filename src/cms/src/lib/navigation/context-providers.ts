import type { Payload, Where } from 'payload';

import {
  extractLexicalHeadings,
  extractPageSectionHeadings,
  pageSlugFromPath,
  type NavNode,
} from 'contracts';

import type { NavigationContext, SiteNavigationProvider } from './types';

function cleanPathname(pathname: string | null | undefined): string | null {
  if (!pathname) return null;
  const clean = pathname.split('?')[0]?.split('#')[0]?.trim() ?? '';
  if (!clean || !clean.startsWith('/')) return null;
  return clean.replace(/\/+$/, '') || '/';
}

const RESERVED_BLOG_SEGMENTS = new Set([
  'thread',
  'threads',
  'tag',
  'tags',
  'author',
  'authors',
  'rss.xml',
]);

/** Извлекает slug статьи из `/blog/<slug>`, исключая служебные разделы блога. */
export function articleSlugFromPath(pathname: string | null | undefined): string | null {
  const clean = cleanPathname(pathname);
  if (!clean || !clean.startsWith('/blog/')) return null;
  const rest = clean.slice('/blog/'.length);
  if (!rest || rest.includes('/')) return null;
  if (RESERVED_BLOG_SEGMENTS.has(rest)) return null;
  return rest;
}

/** Извлекает slug серии (треда) из `/blog/thread/<slug>`. */
export function threadSlugFromPath(pathname: string | null | undefined): string | null {
  const clean = cleanPathname(pathname);
  if (!clean || !clean.startsWith('/blog/thread/')) return null;
  const rest = clean.slice('/blog/thread/'.length);
  if (!rest || rest.includes('/')) return null;
  return rest;
}

/** Считает общее число узлов в дереве навигации (включая вложенные `children`). */
export function countNavNodes(nodes: readonly NavNode[]): number {
  let total = 0;
  for (const node of nodes) {
    total += 1;
    if (node.children && node.children.length > 0) {
      total += countNavNodes(node.children);
    }
  }
  return total;
}

/** Загружает опубликованные статьи серии (треда) в хронологическом порядке. */
export async function loadThreadArticleNodes(
  payload: Payload,
  threadId: string | number,
  limit = 100,
): Promise<NavNode[]> {
  try {
    const found = await payload.find({
      collection: 'articles',
      where: {
        and: [{ thread: { equals: threadId } }, { status: { equals: 'published' } }],
      },
      sort: 'publishedAt',
      limit,
      depth: 0,
      overrideAccess: true,
    });
    const out: NavNode[] = [];
    for (const raw of found.docs ?? []) {
      const doc = raw as unknown as Record<string, unknown>;
      const slug = typeof doc['slug'] === 'string' ? doc['slug'].trim() : '';
      const title = typeof doc['title'] === 'string' ? doc['title'].trim() : slug;
      if (!slug || !title) continue;
      out.push({
        id: `thread-article:${slug}`,
        label: title,
        href: `/blog/${slug}`,
        sitemap: { include: false },
      });
    }
    return out;
  } catch {
    return [];
  }
}

export interface LoadPublishedArticlesOptions {
  readonly authorId?: string | number | undefined;
  readonly tagId?: string | number | undefined;
  readonly excludeHiddenThreads?: boolean | undefined;
  readonly excludeThreadIds?: ReadonlySet<string> | undefined;
  readonly excludeSlug?: string | undefined;
  readonly limit?: number | undefined;
}

/**
 * Загружает опубликованные статьи блога в порядке от свежих к старым.
 *
 * @remarks
 * Скрытые треды (`hideFromBlogFeed: true`) и черновые треды фильтруются в JS
 * поверх `depth: 1`, чтобы SQLite `LEFT JOIN` не отсекал статьи без треда.
 */
export async function loadPublishedArticleNodes(
  payload: Payload,
  options: LoadPublishedArticlesOptions = {},
): Promise<NavNode[]> {
  const limit = options.limit ?? 30;
  const clauses: Where[] = [{ status: { equals: 'published' } }];
  if (options.authorId !== undefined) {
    clauses.push({ author: { equals: options.authorId } });
  }
  if (options.tagId !== undefined) {
    clauses.push({ tags: { equals: options.tagId } });
  }
  const where: Where = clauses.length === 1 ? clauses[0]! : { and: clauses };

  try {
    const found = await payload.find({
      collection: 'articles',
      where,
      sort: '-publishedAt',
      limit: options.excludeHiddenThreads || options.excludeThreadIds ? limit * 2 : limit,
      depth: options.excludeHiddenThreads || options.excludeThreadIds ? 1 : 0,
      overrideAccess: true,
    });

    const out: NavNode[] = [];
    for (const raw of found.docs ?? []) {
      const doc = raw as unknown as Record<string, unknown>;
      const slug = typeof doc['slug'] === 'string' ? doc['slug'].trim() : '';
      const title = typeof doc['title'] === 'string' ? doc['title'].trim() : slug;
      if (!slug || !title) continue;
      if (options.excludeSlug && slug === options.excludeSlug) continue;

      const threadRef = doc['thread'];
      if (threadRef && typeof threadRef === 'object') {
        const threadObj = threadRef as {
          id?: string | number;
          status?: string;
          hideFromBlogFeed?: boolean;
        };
        if (options.excludeHiddenThreads) {
          if (threadObj.hideFromBlogFeed) continue;
          if (threadObj.status !== undefined && threadObj.status !== 'published') continue;
        }
        if (
          options.excludeThreadIds &&
          threadObj.id !== undefined &&
          options.excludeThreadIds.has(String(threadObj.id))
        ) {
          continue;
        }
      } else if (
        options.excludeThreadIds &&
        (typeof threadRef === 'string' || typeof threadRef === 'number') &&
        options.excludeThreadIds.has(String(threadRef))
      ) {
        continue;
      }

      out.push({
        id: `ctx-article:${slug}`,
        label: title,
        href: `/blog/${slug}`,
        sitemap: { include: false },
      });
      if (out.length >= limit) break;
    }
    return out;
  } catch {
    return [];
  }
}

export const articleHeadingsProvider: SiteNavigationProvider = {
  key: 'article:headings',
  scope: 'context',
  module: 'blog',
  resolve: async (ctx: NavigationContext) => {
    const slug = articleSlugFromPath(ctx.pathname);
    if (!slug) return [];
    try {
      const found = await ctx.payload.find({
        collection: 'articles',
        where: {
          and: [{ slug: { equals: slug } }, { status: { equals: 'published' } }],
        },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      });
      const article = found.docs[0] as unknown as { body?: unknown } | undefined;
      return article ? extractLexicalHeadings(article.body) : [];
    } catch {
      return [];
    }
  },
};

export const blogThreadItemsProvider: SiteNavigationProvider = {
  key: 'blog:thread-items',
  scope: 'context',
  module: 'blog',
  resolve: async (ctx: NavigationContext) => {
    const limit = ctx.item?.limit ?? ctx.limit ?? 100;
    const threadSlug = threadSlugFromPath(ctx.pathname);
    if (threadSlug) {
      try {
        const threads = await ctx.payload.find({
          collection: 'threads',
          where: {
            and: [{ slug: { equals: threadSlug } }, { status: { equals: 'published' } }],
          },
          limit: 1,
          depth: 0,
          overrideAccess: true,
        });
        const thread = threads.docs[0] as { id?: string | number } | undefined;
        if (thread?.id === undefined) return [];
        return loadThreadArticleNodes(ctx.payload, thread.id, limit);
      } catch {
        return [];
      }
    }

    const articleSlug = articleSlugFromPath(ctx.pathname);
    if (!articleSlug) return [];
    try {
      const found = await ctx.payload.find({
        collection: 'articles',
        where: {
          and: [{ slug: { equals: articleSlug } }, { status: { equals: 'published' } }],
        },
        limit: 1,
        depth: 1,
        overrideAccess: true,
      });
      const article = found.docs[0] as unknown as { thread?: unknown } | undefined;
      const threadRef = article?.thread;
      if (
        threadRef &&
        typeof threadRef === 'object' &&
        'status' in threadRef &&
        (threadRef as { status?: unknown }).status !== 'published'
      ) {
        return [];
      }
      const threadId =
        typeof threadRef === 'string' || typeof threadRef === 'number'
          ? threadRef
          : threadRef && typeof threadRef === 'object' && 'id' in threadRef
            ? ((threadRef as { id?: string | number }).id ?? null)
            : null;
      if (threadId === null) return [];
      return loadThreadArticleNodes(ctx.payload, threadId, limit);
    } catch {
      return [];
    }
  },
};

export const pageHeadingsProvider: SiteNavigationProvider = {
  key: 'page:headings',
  scope: 'context',
  resolve: async (ctx: NavigationContext) => {
    const slug = pageSlugFromPath(ctx.pathname);
    if (!slug) return [];
    try {
      const found = await ctx.payload.find({
        collection: 'pages',
        where: {
          and: [{ slug: { equals: slug } }, { _status: { equals: 'published' } }],
        },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      });
      const page = found.docs[0] as unknown as
        | { blocks?: readonly Record<string, unknown>[] }
        | undefined;
      return page ? extractPageSectionHeadings(page.blocks) : [];
    } catch {
      return [];
    }
  },
};

/** Контекстные провайдеры (`scope: 'context'`): в `sitemap.xml` не попадают. */
export const contextNavigationProviders: readonly SiteNavigationProvider[] = [
  articleHeadingsProvider,
  blogThreadItemsProvider,
  pageHeadingsProvider,
];
