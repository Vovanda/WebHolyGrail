import type { Payload } from 'payload';

import {
  collectSitemapEntries,
  isSafeNavHref,
  legacyNavToNodes,
  pageSlugFromPath,
  siteNav,
  type MenuDoc,
  type NavItem,
  type NavNode,
  type PageSlotMode,
  type ResolvedSiteNavigation,
  type ResolvedSlot,
  type SiteNavigationSettings,
  type SiteSettings,
  type SitemapEntry,
} from 'contracts';

import { readToggles } from '../toggles/source';
import { resolveContextPanel, type PageDocForNav } from './context-panel';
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
      deps: { loadMenu, resolveMenuItems },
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
