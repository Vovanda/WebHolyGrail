import type { Payload } from 'payload';

import {
  collectSitemapEntries,
  extractLexicalHeadings,
  extractPageSectionHeadings,
  isModuleEnabled,
  isSafeNavHref,
  legacyNavToNodes,
  pageSlugFromPath,
  siteNav,
  type ContextPanelSide,
  type MenuDoc,
  type NavItem,
  type NavNode,
  type PageNavigationOverrides,
  type PageSlotMode,
  type ResolvedContextPanel,
  type ResolvedSiteNavigation,
  type ResolvedSlot,
  type SiteContextPanelSettings,
  type SiteNavigationSettings,
  type SiteSettings,
  type SitemapEntry,
} from 'contracts';

import { readToggles } from '../toggles/source';
import {
  articleSlugFromPath,
  countNavNodes,
  loadPublishedArticleNodes,
  loadThreadArticleNodes,
  threadSlugFromPath,
} from './context-providers';
import { allNavigationProviders, isProviderEnabled, resolveCollectionSource } from './providers';
import type { NavigationContext, SiteNavigationProvider } from './types';

function asMenuDoc(value: unknown): MenuDoc | null {
  if (value && typeof value === 'object' && 'items' in value) {
    return value as MenuDoc;
  }
  return null;
}

function asMenuId(value: unknown): string | number | null {
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (value && typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id;
    if (typeof id === 'string' || typeof id === 'number') return id;
  }
  return null;
}

async function loadMenu(payload: Payload, ref: unknown): Promise<MenuDoc | null> {
  const inline = asMenuDoc(ref);
  if (inline) return inline;
  const id = asMenuId(ref);
  if (id === null) return null;
  try {
    return (await payload.findByID({
      collection: 'menus',
      id,
      depth: 0,
      overrideAccess: true,
    })) as unknown as MenuDoc;
  } catch {
    return null;
  }
}

/**
 * Раскрывает пункты одного документа `Menus` в единое дерево `NavNode[]`.
 */
export async function resolveMenuItems(
  menu: MenuDoc | null | undefined,
  ctx: NavigationContext,
  providers: readonly SiteNavigationProvider[] = allNavigationProviders(),
): Promise<NavNode[]> {
  const items = menu?.items ?? [];
  const out: NavNode[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item) continue;
    const itemId = item.id ?? `menu-${menu?.slug ?? 'm'}-${i}`;
    const kind = item.kind ?? 'link';

    if (kind === 'link') {
      const label = item.label?.trim() ?? '';
      const rawHref = item.href?.trim() ?? '';
      if (rawHref && !isSafeNavHref(rawHref)) continue;
      if (!label) continue;

      const children: NavNode[] = [];
      for (let c = 0; c < (item.children ?? []).length; c++) {
        const child = item.children?.[c];
        if (!child) continue;
        const cLabel = child.label?.trim() ?? '';
        const cHref = child.href?.trim() ?? '';
        if (!cLabel || !cHref || !isSafeNavHref(cHref)) continue;
        children.push({
          id: child.id ?? `${itemId}-c-${c}`,
          label: cLabel,
          href: cHref,
          ...(child.external ? { external: true } : {}),
        });
      }

      if (!rawHref && children.length === 0) continue;

      out.push({
        id: itemId,
        label,
        ...(rawHref ? { href: rawHref } : {}),
        ...(item.external ? { external: true } : {}),
        ...(children.length > 0 ? { children } : {}),
      });
      continue;
    }

    // kind === 'dynamic'
    let resolvedNodes: NavNode[] = [];
    if (item.sourceKey === 'collection') {
      resolvedNodes = await resolveCollectionSource({ ...ctx, item }, item);
    } else if (item.sourceKey) {
      const provider = providers.find((p) => p.key === item.sourceKey);
      if (provider && isProviderEnabled(provider, ctx.toggles)) {
        resolvedNodes = await provider.resolve({ ...ctx, item });
      }
    }

    if (resolvedNodes.length === 0) continue;

    if (item.mode === 'inline') {
      out.push(...resolvedNodes);
    } else {
      const label = item.label?.trim() ?? '';
      const rawHref = item.href?.trim() ?? '';
      if (rawHref && !isSafeNavHref(rawHref)) continue;
      if (!label) {
        out.push(...resolvedNodes);
      } else {
        out.push({
          id: itemId,
          label,
          ...(rawHref ? { href: rawHref } : {}),
          children: resolvedNodes,
        });
      }
    }
  }

  return out;
}

async function resolveSlot({
  payload,
  ctx,
  providers,
  pageMode,
  pageMenuRef,
  globalMenuRef,
  legacyFallback,
}: {
  readonly payload: Payload;
  readonly ctx: NavigationContext;
  readonly providers: readonly SiteNavigationProvider[];
  readonly pageMode?: PageSlotMode | null | undefined;
  readonly pageMenuRef?: unknown;
  readonly globalMenuRef?: unknown;
  readonly legacyFallback: readonly NavItem[];
}): Promise<ResolvedSlot> {
  if (pageMode === 'hide') {
    return { visible: false, items: [] };
  }

  if (pageMode === 'custom') {
    const customMenu = await loadMenu(payload, pageMenuRef);
    if (customMenu) {
      return { visible: true, items: await resolveMenuItems(customMenu, ctx, providers) };
    }
  }

  const globalMenu = await loadMenu(payload, globalMenuRef);
  if (globalMenu) {
    return { visible: true, items: await resolveMenuItems(globalMenu, ctx, providers) };
  }

  return { visible: true, items: legacyNavToNodes(legacyFallback) };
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

interface PageDocForNav {
  readonly navigation?: PageNavigationOverrides;
  readonly blocks?: readonly Record<string, unknown>[];
}

async function resolveContextPanel({
  payload,
  ctx,
  providers,
  pathname,
  toggles,
  slots,
  pageDoc,
}: {
  readonly payload: Payload;
  readonly ctx: NavigationContext;
  readonly providers: readonly SiteNavigationProvider[];
  readonly pathname: string | null | undefined;
  readonly toggles: Readonly<Record<string, boolean>>;
  readonly slots: SiteNavigationSettings | undefined;
  readonly pageDoc: PageDocForNav | undefined;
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
      const customMenu = await loadMenu(payload, pageNav.sidebarMenu);
      if (customMenu) {
        const items = await resolveMenuItems(customMenu, ctx, providers);
        return items.length > 0
          ? { visible: true, title: customMenu.title || 'Навигация', side, items }
          : hiddenContextPanel(side);
      }
    }
    const globalSidebar = await loadMenu(payload, slots?.sidebarMenu);
    if (globalSidebar) {
      const items = await resolveMenuItems(globalSidebar, ctx, providers);
      return items.length > 0
        ? { visible: true, title: globalSidebar.title || 'Навигация', side, items }
        : hiddenContextPanel(side);
    }
    if (pagesMode !== 'off') {
      const anchors = extractPageSectionHeadings(pageDoc.blocks);
      if (anchors.length >= 2) {
        return { visible: true, title: 'На этой странице', side, items: anchors };
      }
    }
    return hiddenContextPanel(side);
  }

  // Глобальный sidebarMenu действует и на не-страничных маршрутах (/blog, /specialists/* и др.).
  const globalSidebar = await loadMenu(payload, slots?.sidebarMenu);
  if (globalSidebar) {
    const items = await resolveMenuItems(globalSidebar, ctx, providers);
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
 * Контекстная панель для `/blog`, `/blog/threads`, `/blog/authors`, `/blog/tags`
 * и авторских страниц `/blog/author/[slug]` (`/threads`), когда глобальный
 * `sidebarMenu` не задан.
 */
async function resolveBlogSectionContextPanel({
  payload,
  pathname,
  side,
}: {
  readonly payload: Payload;
  readonly pathname: string;
  readonly side: 'left' | 'right';
}): Promise<ResolvedContextPanel | null> {
  const clean = pathname.split('?')[0]?.split('#')[0]?.replace(/\/+$/, '') || '/';
  const authorMatch = clean.match(/^\/blog\/author\/([^/]+)(?:\/threads)?$/);

  if (authorMatch) {
    const authorSlug = authorMatch[1]!;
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

      const threadIds = new Set(rawThreads.map((t) => String(t.id!)));
      const [threadChildrenList, standaloneArticles] = await Promise.all([
        Promise.all(rawThreads.map((t) => loadThreadArticleNodes(payload, t.id!, 50))),
        loadPublishedArticleNodes(payload, {
          authorId: author.id,
          excludeThreadIds: threadIds.size > 0 ? threadIds : undefined,
          limit: 30,
        }),
      ]);

      const threadNodes: NavNode[] = rawThreads.map((t, idx) => {
        const articlesInThread = threadChildrenList[idx] ?? [];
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

  if (
    clean !== '/blog' &&
    clean !== '/blog/threads' &&
    clean !== '/blog/authors' &&
    clean !== '/blog/tags' &&
    !tagMatch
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
        ...(tagMatch
          ? { where: { slug: { equals: tagMatch[1]! } }, limit: 1 }
          : { limit: clean === '/blog/tags' ? 30 : 1 }),
        depth: 0,
        overrideAccess: true,
      }),
      tagMatch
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

    const threadChildrenList = await Promise.all(
      rawPublicThreads.map((t) => loadThreadArticleNodes(payload, t.id!, 50)),
    );

    const publicThreads: NavNode[] = rawPublicThreads.map((t, idx) => {
      const articlesInThread = threadChildrenList[idx] ?? [];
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
    if (tagMatch) {
      const tagDoc = tagsFound.docs?.[0] as unknown as
        | { id?: string | number; name?: string; title?: string; slug?: string }
        | undefined;
      if (tagDoc?.id !== undefined) {
        tagTitle = (tagDoc.name ?? tagDoc.title)?.trim() || undefined;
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
            .map((raw) => raw as unknown as { slug?: string; name?: string; title?: string })
            .filter((t) => Boolean(t.slug && (t.name || t.title)))
            .map((t) => ({
              id: `ctx-blog-tag:${t.slug}`,
              label: (t.name ?? t.title)!.trim(),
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

/**
 * Вычисляет все глобальные слоты навигации для конкретного пути страницы.
 */
export async function resolveSiteNavigation({
  payload,
  pathname,
  toggles: togglesOverride,
  providers = allNavigationProviders(),
}: {
  readonly payload: Payload;
  readonly pathname?: string | null | undefined;
  readonly toggles?: Readonly<Record<string, boolean>> | undefined;
  readonly providers?: readonly SiteNavigationProvider[] | undefined;
}): Promise<ResolvedSiteNavigation> {
  const [settings, toggles] = await Promise.all([
    payload.findGlobal({
      slug: 'site-settings',
      depth: 1,
      overrideAccess: true,
    }) as unknown as Promise<SiteSettings & { navigationSlots?: SiteNavigationSettings }>,
    togglesOverride ? Promise.resolve(togglesOverride) : readToggles(payload),
  ]);

  const slug = pageSlugFromPath(pathname);
  let pageDoc: PageDocForNav | undefined;
  if (slug) {
    try {
      const found = await payload.find({
        collection: 'pages',
        where: {
          and: [{ slug: { equals: slug } }, { _status: { equals: 'published' } }],
        },
        limit: 1,
        depth: 1,
        overrideAccess: true,
      });
      pageDoc = found.docs[0] as unknown as PageDocForNav | undefined;
    } catch {
      pageDoc = undefined;
    }
  }
  const pageNav = pageDoc?.navigation;

  const ctx: NavigationContext = { payload, toggles, pathname };
  const slots = settings.navigationSlots;
  const hasAnyGlobalSlot = Boolean(
    slots?.headerMenu || slots?.drawerMenu || slots?.footerMenu || slots?.sidebarMenu,
  );
  // TODO(remove-legacy-main-footer-nav): убрать legacy fallback после перевода всех 5 сайтов на Menus.
  // Включаем фолбэк только пока ни один глобальный слот не назначен, иначе очищенный владельцем
  // слот воскрешал бы скрытые mainNav/footerNav.
  const mainLegacy = hasAnyGlobalSlot ? [] : siteNav({ ...settings, toggles });
  const footerLegacy = hasAnyGlobalSlot
    ? []
    : settings.footerNav?.length
      ? settings.footerNav
      : mainLegacy;

  const [header, drawer, footer, contextPanel] = await Promise.all([
    resolveSlot({
      payload,
      ctx,
      providers,
      pageMode: pageNav?.headerMode,
      pageMenuRef: pageNav?.headerMenu,
      globalMenuRef: slots?.headerMenu,
      legacyFallback: mainLegacy,
    }),
    resolveSlot({
      payload,
      ctx,
      providers,
      pageMode: pageNav?.drawerMode,
      pageMenuRef: pageNav?.drawerMenu,
      globalMenuRef: slots?.drawerMenu,
      legacyFallback: mainLegacy,
    }),
    resolveSlot({
      payload,
      ctx,
      providers,
      pageMode: pageNav?.footerMode,
      pageMenuRef: pageNav?.footerMenu,
      globalMenuRef: slots?.footerMenu,
      legacyFallback: footerLegacy,
    }),
    resolveContextPanel({
      payload,
      ctx,
      providers,
      pathname,
      toggles,
      slots,
      pageDoc,
    }),
  ]);

  return { header, drawer, footer, contextPanel };
}

/**
 * Собирает единый `sitemap` со всех активных `scope: 'site'` провайдеров и назначенных меню.
 */
export async function resolveSiteSitemap({
  payload,
  baseUrl,
  toggles: togglesOverride,
  providers = allNavigationProviders(),
}: {
  readonly payload: Payload;
  readonly baseUrl: string;
  readonly toggles?: Readonly<Record<string, boolean>> | undefined;
  readonly providers?: readonly SiteNavigationProvider[] | undefined;
}): Promise<SitemapEntry[]> {
  const [settings, toggles] = await Promise.all([
    payload.findGlobal({
      slug: 'site-settings',
      depth: 1,
      overrideAccess: true,
    }) as unknown as Promise<SiteSettings & { navigationSlots?: SiteNavigationSettings }>,
    togglesOverride ? Promise.resolve(togglesOverride) : readToggles(payload),
  ]);

  const ctx: NavigationContext = { payload, toggles };
  const nodes: NavNode[] = [];

  for (const provider of providers) {
    if (provider.scope !== 'site') continue;
    // pages:prefix и универсальные/списочные вставки не дублируем поверх pages:all
    if (provider.key === 'pages:prefix') continue;
    if (!isProviderEnabled(provider, toggles)) continue;
    const part = await provider.resolve(ctx);
    nodes.push(...part);
  }

  const slots = settings.navigationSlots;
  const menuRefs = [
    slots?.headerMenu,
    slots?.drawerMenu,
    slots?.footerMenu,
    slots?.sidebarMenu,
  ].filter(Boolean);
  if (menuRefs.length > 0) {
    const seenIds = new Set<string>();
    const seenObjects = new Set<object>();
    for (const ref of menuRefs) {
      const id = asMenuId(ref);
      if (id !== null) {
        const key = String(id);
        if (seenIds.has(key)) continue;
        seenIds.add(key);
      } else if (ref && typeof ref === 'object') {
        if (seenObjects.has(ref)) continue;
        seenObjects.add(ref);
      }
      const menu = await loadMenu(payload, ref);
      if (menu) nodes.push(...(await resolveMenuItems(menu, ctx, providers)));
    }
  } else {
    nodes.push(...legacyNavToNodes(settings.mainNav ?? []));
  }

  return collectSitemapEntries(nodes, baseUrl);
}
