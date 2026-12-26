import type { Payload } from 'payload';

import {
  countNavNodes,
  extractLexicalHeadings,
  extractPageSectionHeadings,
  isModuleEnabled,
  type ContextPanelSide,
  type MenuDoc,
  type NavNode,
  type PageNavigationOverrides,
  type ResolvedContextPanel,
  type SiteContextPanelSettings,
  type SiteNavigationSettings,
} from 'contracts';

import {
  articleSlugFromPath,
  loadArticlesByThreadIds,
  loadPublishedArticleNodes,
  loadThreadArticleNodes,
  safeDecodeSegment,
  threadSlugFromPath,
} from './context-providers';
import type { NavigationContext, SiteNavigationProvider } from './types';

export interface PageDocForNav {
  readonly navigation?: PageNavigationOverrides;
  readonly blocks?: readonly Record<string, unknown>[];
}

export interface ContextPanelDeps {
  readonly loadMenu: (payload: Payload, ref: unknown) => Promise<MenuDoc | null>;
  readonly resolveMenuItems: (
    menu: MenuDoc | null | undefined,
    ctx: NavigationContext,
    providers?: readonly SiteNavigationProvider[],
  ) => Promise<NavNode[]>;
}

function hiddenContextPanel(side: ContextPanelSide): ResolvedContextPanel {
  return { visible: false, title: '', side, items: [] };
}

function isSpecializedSidebarRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const clean = pathname.split('?')[0]?.split('#')[0]?.trim().replace(/\/+$/, '') || '/';
  return (
    clean === '/shop' ||
    clean.startsWith('/shop/') ||
    clean === '/video' ||
    clean.startsWith('/video/') ||
    clean.startsWith('/channel/')
  );
}

/**
 * Вычисляет контекстную боковую панель (`SideTreePanel`) для текущего маршрута.
 */
export async function resolveContextPanel({
  payload,
  ctx,
  providers,
  pathname,
  toggles,
  slots,
  pageDoc,
  deps,
}: {
  readonly payload: Payload;
  readonly ctx: NavigationContext;
  readonly providers: readonly SiteNavigationProvider[];
  readonly pathname: string | null | undefined;
  readonly toggles: Readonly<Record<string, boolean>>;
  readonly slots: SiteNavigationSettings | undefined;
  readonly pageDoc: PageDocForNav | undefined;
  readonly deps: ContextPanelDeps;
}): Promise<ResolvedContextPanel> {
  const cfg: SiteContextPanelSettings = slots?.contextPanel ?? {};
  const side: ContextPanelSide = cfg.side === 'right' ? 'right' : 'left';
  const articlesMode = cfg.articles ?? 'auto';
  const threadsMode = cfg.threads ?? 'auto';
  const pagesMode = cfg.pages ?? 'auto';

  if (isSpecializedSidebarRoute(pathname)) {
    return hiddenContextPanel(side);
  }

  const blogEnabled = isModuleEnabled(toggles, 'blog');
  const articleSlug = articleSlugFromPath(pathname);
  if (articleSlug) {
    if (!blogEnabled || articlesMode === 'off') return hiddenContextPanel(side);
    try {
      const found = await payload.find({
        collection: 'articles',
        where: {
          and: [{ slug: { equals: articleSlug } }, { status: { equals: 'published' } }],
        },
        limit: 1,
        depth: 1,
        overrideAccess: true,
      });
      const article = found.docs[0] as unknown as
        | {
            body?: unknown;
            thread?:
              | { id?: string | number; slug?: string; title?: string; status?: string }
              | string
              | number;
          }
        | undefined;
      if (!article) return hiddenContextPanel(side);

      const rawHeadings = articlesMode === 'thread' ? [] : extractLexicalHeadings(article.body);
      const headings = countNavNodes(rawHeadings) >= 2 ? rawHeadings : [];

      let threadTitle = 'Серия статей';
      let threadSlug: string | undefined;
      let threadItems: NavNode[] = [];
      if (articlesMode !== 'headings' && article.thread) {
        const ref = article.thread;
        const isUnpublishedThread =
          typeof ref === 'object' &&
          ref !== null &&
          ref.status !== undefined &&
          ref.status !== 'published';
        if (!isUnpublishedThread) {
          const threadId =
            typeof ref === 'string' || typeof ref === 'number' ? ref : (ref.id ?? null);
          if (typeof ref === 'object' && ref) {
            if (ref.title?.trim()) threadTitle = ref.title.trim();
            if (ref.slug?.trim()) threadSlug = ref.slug.trim();
          }
          if (threadId !== null) {
            const loaded = await loadThreadArticleNodes(payload, threadId);
            if (loaded.length >= 2) threadItems = loaded;
          }
        }
      }

      if (articlesMode === 'headings') {
        return headings.length > 0
          ? { visible: true, title: 'Содержание', side, items: headings }
          : hiddenContextPanel(side);
      }
      if (articlesMode === 'thread') {
        return threadItems.length > 0
          ? { visible: true, title: threadTitle, side, items: threadItems }
          : hiddenContextPanel(side);
      }

      // auto
      if (headings.length > 0 && threadItems.length > 0) {
        return {
          visible: true,
          title: 'Навигация',
          side,
          items: [
            { id: 'ctx-headings', label: 'Содержание', children: headings },
            {
              id: 'ctx-thread',
              label: threadTitle,
              ...(threadSlug ? { href: `/blog/thread/${threadSlug}` } : {}),
              children: threadItems,
            },
          ],
        };
      }
      if (headings.length > 0) {
        const otherArticles = await loadPublishedArticleNodes(payload, {
          excludeHiddenThreads: true,
          excludeSlug: articleSlug,
          limit: 20,
        });
        if (otherArticles.length > 0) {
          return {
            visible: true,
            title: 'Навигация',
            side,
            items: [
              { id: 'ctx-headings', label: 'Содержание', children: headings },
              {
                id: 'ctx-blog-other-articles',
                label: 'Другие записи',
                href: '/blog',
                children: otherArticles,
              },
            ],
          };
        }
        return { visible: true, title: 'Содержание', side, items: headings };
      }
      if (threadItems.length > 0) {
        return { visible: true, title: threadTitle, side, items: threadItems };
      }
      return hiddenContextPanel(side);
    } catch {
      return hiddenContextPanel(side);
    }
  }

  const threadSlug = threadSlugFromPath(pathname);
  if (threadSlug) {
    if (!blogEnabled || threadsMode === 'off') return hiddenContextPanel(side);
    try {
      const threads = await payload.find({
        collection: 'threads',
        where: {
          and: [{ slug: { equals: threadSlug } }, { status: { equals: 'published' } }],
        },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      });
      const thread = threads.docs[0] as unknown as
        | { id?: string | number; title?: string }
        | undefined;
      if (thread?.id === undefined) return hiddenContextPanel(side);
      const items = await loadThreadArticleNodes(payload, thread.id);
      if (items.length < 2) return hiddenContextPanel(side);
      return {
        visible: true,
        title: thread.title?.trim() || 'Серия статей',
        side,
        items,
      };
    } catch {
      return hiddenContextPanel(side);
    }
  }

  if (pageDoc) {
    const pageNav = pageDoc.navigation;
    if (pageNav?.sidebarMode === 'hide') {
      return hiddenContextPanel(side);
    }
    if (pageNav?.sidebarMode === 'custom') {
      const customMenu = await deps.loadMenu(payload, pageNav.sidebarMenu);
      if (customMenu) {
        const items = await deps.resolveMenuItems(customMenu, ctx, providers);
        return items.length > 0
          ? { visible: true, title: customMenu.title || 'Навигация', side, items }
          : hiddenContextPanel(side);
      }
    }
    const globalSidebar = await deps.loadMenu(payload, slots?.sidebarMenu);
    if (globalSidebar) {
      const items = await deps.resolveMenuItems(globalSidebar, ctx, providers);
      return items.length > 0
        ? { visible: true, title: globalSidebar.title || 'Навигация', side, items }
        : hiddenContextPanel(side);
    }
    if (pagesMode !== 'off') {
      const anchors = extractPageSectionHeadings(pageDoc.blocks, toggles);
      if (anchors.length >= 2) {
        return { visible: true, title: 'На этой странице', side, items: anchors };
      }
    }
    return hiddenContextPanel(side);
  }

  // Глобальный sidebarMenu действует и на не-страничных маршрутах (/blog, /specialists/* и др.).
  const globalSidebar = await deps.loadMenu(payload, slots?.sidebarMenu);
  if (globalSidebar) {
    const items = await deps.resolveMenuItems(globalSidebar, ctx, providers);
    return items.length > 0
      ? { visible: true, title: globalSidebar.title || 'Навигация', side, items }
      : hiddenContextPanel(side);
  }

  // Если глобальный sidebarMenu не задан, на индексных и авторских страницах блога
  // отдаём структурированную контекстную панель с разделами и сериями.
  if (blogEnabled && pathname) {
    const blogContext = await resolveBlogSectionContextPanel({ payload, pathname, side });
    if (blogContext) return blogContext;
  }

  return hiddenContextPanel(side);
}

/**
 * Контекстная панель для `/blog`, `/blog/threads`, `/blog/authors`, `/blog/tags`,
 * `/blog/tag/[slug]` и авторских страниц `/blog/author/[slug]` (`/threads`),
 * когда глобальный `sidebarMenu` не задан.
 */
async function resolveBlogSectionContextPanel({
  payload,
  pathname,
  side,
}: {
  readonly payload: Payload;
  readonly pathname: string;
  readonly side: ContextPanelSide;
}): Promise<ResolvedContextPanel | null> {
  const clean = pathname.split('?')[0]?.split('#')[0]?.replace(/\/+$/, '') || '/';
  const authorMatch = clean.match(/^\/blog\/author\/([^/]+)(?:\/threads)?$/);

  if (authorMatch) {
    const authorSlug = safeDecodeSegment(authorMatch[1]!);
    try {
      const authorFound = await payload.find({
        collection: 'authors',
        where: { slug: { equals: authorSlug } },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      });
      const author = authorFound.docs[0] as unknown as
        | { id?: string | number; name?: string; slug?: string }
        | undefined;
      if (!author?.id) return null;

      const threadsFound = await payload.find({
        collection: 'threads',
        where: {
          and: [{ status: { equals: 'published' } }, { author: { equals: author.id } }],
        },
        limit: 30,
        depth: 0,
        overrideAccess: true,
      });
      const rawThreads = (threadsFound.docs ?? [])
        .map((raw) => raw as unknown as { id?: string | number; slug?: string; title?: string })
        .filter((t) => Boolean(t.id !== undefined && t.slug && t.title));

      const rawThreadIds = rawThreads.map((t) => t.id!);
      const threadIdSet = new Set(rawThreadIds.map((id) => String(id)));
      const [articlesByThread, standaloneArticles] = await Promise.all([
        loadArticlesByThreadIds(payload, rawThreadIds, 50),
        loadPublishedArticleNodes(payload, {
          authorId: author.id,
          excludeThreadIds: threadIdSet.size > 0 ? threadIdSet : undefined,
          limit: 30,
        }),
      ]);

      const threadNodes: NavNode[] = rawThreads.map((t) => {
        const articlesInThread = articlesByThread.get(String(t.id!)) ?? [];
        return {
          id: `ctx-author-thread:${t.slug}`,
          label: t.title!.trim(),
          href: `/blog/thread/${t.slug!.trim()}`,
          ...(articlesInThread.length > 0
            ? { badge: String(articlesInThread.length), children: articlesInThread }
            : {}),
          sitemap: { include: false },
        };
      });

      if (threadNodes.length === 0 && standaloneArticles.length === 0) return null;

      const sectionChildren: NavNode[] = [
        {
          id: `ctx-author-all:${authorSlug}`,
          label: 'Все записи автора',
          href: `/blog/author/${authorSlug}`,
          sitemap: { include: false },
        },
        ...(threadNodes.length > 0
          ? [
              {
                id: `ctx-author-threads:${authorSlug}`,
                label: 'Все серии автора',
                href: `/blog/author/${authorSlug}/threads`,
                sitemap: { include: false },
              },
            ]
          : []),
      ];

      const groups: NavNode[] = [
        { id: 'ctx-author-nav', label: 'Разделы', children: sectionChildren },
        ...(threadNodes.length > 0
          ? [{ id: 'ctx-author-series', label: 'Серии', children: threadNodes }]
          : []),
        ...(standaloneArticles.length > 0
          ? [
              {
                id: 'ctx-author-articles',
                label: threadNodes.length > 0 ? 'Записи вне серий' : 'Записи',
                children: standaloneArticles,
              },
            ]
          : []),
      ];

      return {
        visible: true,
        title: author.name?.trim() || 'Автор',
        side,
        items: groups,
      };
    } catch {
      return null;
    }
  }

  const tagMatch = clean.match(/^\/blog\/tag\/([^/]+)$/);
  const tagSlug = tagMatch ? safeDecodeSegment(tagMatch[1]!) : null;

  if (
    clean !== '/blog' &&
    clean !== '/blog/threads' &&
    clean !== '/blog/authors' &&
    clean !== '/blog/tags' &&
    !tagSlug
  ) {
    return null;
  }

  try {
    const [threadsFound, authorsFound, tagsFound, recentArticles] = await Promise.all([
      payload.find({
        collection: 'threads',
        where: {
          and: [
            { status: { equals: 'published' } },
            {
              or: [
                { hideFromBlogFeed: { equals: false } },
                { hideFromBlogFeed: { exists: false } },
              ],
            },
          ],
        },
        limit: 15,
        depth: 0,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'authors',
        limit: clean === '/blog/authors' ? 30 : 1,
        depth: 0,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'tags',
        ...(tagSlug
          ? { where: { slug: { equals: tagSlug } }, limit: 1 }
          : { limit: clean === '/blog/tags' ? 30 : 1 }),
        depth: 0,
        overrideAccess: true,
      }),
      tagSlug
        ? Promise.resolve<NavNode[]>([])
        : loadPublishedArticleNodes(payload, { excludeHiddenThreads: true, limit: 30 }),
    ]);

    const rawPublicThreads = (threadsFound.docs ?? [])
      .map(
        (raw) =>
          raw as unknown as {
            id?: string | number;
            slug?: string;
            title?: string;
            hideFromBlogFeed?: boolean;
          },
      )
      .filter((t) => Boolean(t.id !== undefined && t.slug && t.title && !t.hideFromBlogFeed));

    const articlesByThread = await loadArticlesByThreadIds(
      payload,
      rawPublicThreads.map((t) => t.id!),
      50,
    );

    const publicThreads: NavNode[] = rawPublicThreads.map((t) => {
      const articlesInThread = articlesByThread.get(String(t.id!)) ?? [];
      return {
        id: `ctx-blog-thread:${t.slug}`,
        label: t.title!.trim(),
        href: `/blog/thread/${t.slug!.trim()}`,
        ...(articlesInThread.length > 0
          ? { badge: String(articlesInThread.length), children: articlesInThread }
          : {}),
        sitemap: { include: false },
      };
    });

    let tagTitle: string | undefined;
    let tagArticles: NavNode[] = [];
    if (tagSlug) {
      const tagDoc = tagsFound.docs?.[0] as unknown as
        | { id?: string | number; label?: string; slug?: string }
        | undefined;
      if (tagDoc?.id !== undefined) {
        tagTitle = tagDoc.label?.trim() || undefined;
        tagArticles = await loadPublishedArticleNodes(payload, {
          tagId: tagDoc.id,
          excludeHiddenThreads: true,
          limit: 30,
        });
      }
    }

    const authorNodes: NavNode[] =
      clean === '/blog/authors'
        ? (authorsFound.docs ?? [])
            .map((raw) => raw as unknown as { slug?: string; name?: string })
            .filter((a) => Boolean(a.slug && a.name))
            .map((a) => ({
              id: `ctx-blog-author:${a.slug}`,
              label: a.name!.trim(),
              href: `/blog/author/${a.slug!.trim()}`,
              sitemap: { include: false },
            }))
        : [];

    const tagNodes: NavNode[] =
      clean === '/blog/tags'
        ? (tagsFound.docs ?? [])
            .map((raw) => raw as unknown as { slug?: string; label?: string })
            .filter((t) => Boolean(t.slug && t.label))
            .map((t) => ({
              id: `ctx-blog-tag:${t.slug}`,
              label: t.label!.trim(),
              href: `/blog/tag/${t.slug!.trim()}`,
              sitemap: { include: false },
            }))
        : [];

    const sectionItems: NavNode[] = [
      { id: 'ctx-blog-all', label: 'Все записи', href: '/blog', sitemap: { include: false } },
      ...(publicThreads.length > 0
        ? [
            {
              id: 'ctx-blog-threads',
              label: 'Серии',
              href: '/blog/threads',
              sitemap: { include: false },
            },
          ]
        : []),
      ...((authorsFound.docs?.length ?? 0) > 0
        ? [
            {
              id: 'ctx-blog-authors',
              label: 'Авторы',
              href: '/blog/authors',
              sitemap: { include: false },
            },
          ]
        : []),
      ...((tagsFound.docs?.length ?? 0) > 0
        ? [
            {
              id: 'ctx-blog-tags',
              label: 'Темы',
              href: '/blog/tags',
              sitemap: { include: false },
            },
          ]
        : []),
    ];

    const hasContent =
      sectionItems.length >= 2 ||
      publicThreads.length > 0 ||
      recentArticles.length > 0 ||
      tagArticles.length > 0 ||
      authorNodes.length > 0 ||
      tagNodes.length > 0;
    if (!hasContent) return null;

    const groups: NavNode[] = [
      { id: 'ctx-blog-sections', label: 'Разделы блога', children: sectionItems },
      ...(tagArticles.length > 0
        ? [{ id: 'ctx-blog-tag-articles', label: 'Записи по теме', children: tagArticles }]
        : []),
      ...(authorNodes.length > 0
        ? [{ id: 'ctx-blog-authors-list', label: 'Авторы блога', children: authorNodes }]
        : []),
      ...(tagNodes.length > 0
        ? [{ id: 'ctx-blog-tags-list', label: 'Все темы', children: tagNodes }]
        : []),
      ...(publicThreads.length > 0
        ? [{ id: 'ctx-blog-series', label: 'Серии', children: publicThreads }]
        : []),
      ...(recentArticles.length > 0 && clean !== '/blog/authors' && clean !== '/blog/tags'
        ? [{ id: 'ctx-blog-recent', label: 'Последние записи', children: recentArticles }]
        : []),
    ];

    return {
      visible: true,
      title: tagTitle ? `Тема: ${tagTitle}` : 'Блог',
      side,
      items: groups,
    };
  } catch {
    return null;
  }
}
