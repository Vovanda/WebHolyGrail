/**
 * Единая модель навигации сайта: узел дерева, слоты, шаблоны URL и сбор sitemap.
 *
 * @remarks
 * Чистый модуль без I/O и без зависимостей от Payload/Next (R3, R11).
 * Один атом {@link NavNode} обслуживает шапку, боковое меню, подвал,
 * контекстное дерево (`SideTreePanel`) и `sitemap.xml`.
 */

import type { NavItem } from './globals';
import { RESERVED_ROUTES } from './modules';

/** Максимальная глубина вложенности при сборке дерева из плоского списка. */
export const MAX_NAV_DEPTH = 4;

/** Префиксы системных и модульных маршрутов, не являющихся страницами коллекции `pages`. */
const NON_PAGE_PREFIXES: readonly string[] = [
  ...RESERVED_ROUTES.map((route) => `/${route}`),
  '/cart',
];

/** Метаданные узла для генератора `sitemap.xml`. */
export interface NavSitemapMeta {
  readonly include?: boolean | undefined;
  readonly lastModified?: string | undefined;
  readonly priority?: number | undefined;
  readonly changeFrequency?:
    | 'always'
    | 'hourly'
    | 'daily'
    | 'weekly'
    | 'monthly'
    | 'yearly'
    | 'never'
    | undefined;
}

/** Единый узел навигационного дерева. */
export interface NavNode {
  readonly id: string;
  readonly label: string;
  readonly href?: string | undefined;
  readonly external?: boolean | undefined;
  readonly badge?: string | undefined;
  readonly children?: readonly NavNode[] | undefined;
  readonly sitemap?: NavSitemapMeta | undefined;
}

/** Имена глобальных слотов навигации. */
export type NavigationSlotName = 'header' | 'drawer' | 'footer';

/** Режим переопределения слота на конкретной странице. */
export type PageSlotMode = 'inherit' | 'custom' | 'hide';

/** Вычисленное содержимое одного слота. */
export interface ResolvedSlot {
  readonly visible: boolean;
  readonly items: readonly NavNode[];
}

/** Все вычисленные слоты навигации для текущего маршрута. */
export interface ResolvedSiteNavigation {
  readonly header: ResolvedSlot;
  readonly drawer: ResolvedSlot;
  readonly footer: ResolvedSlot;
}

/** Одна каноническая запись для `sitemap.xml`. */
export interface SitemapEntry {
  readonly url: string;
  readonly lastModified?: string | undefined;
  readonly priority?: number | undefined;
  readonly changeFrequency?: NavSitemapMeta['changeFrequency'] | undefined;
}

/** Конфигурация универсального декларативного источника из коллекции сайта. */
export interface MenuCollectionSourceConfig {
  readonly collectionSlug: string;
  readonly labelField: string;
  readonly hrefTemplate: string;
  readonly parentField?: string | undefined;
  readonly sort?: string | undefined;
}

/** Пункт коллекции `Menus`. */
export interface MenuItemDoc {
  readonly id?: string | undefined;
  readonly kind?: 'link' | 'dynamic' | undefined;
  readonly label?: string | null | undefined;
  readonly href?: string | null | undefined;
  readonly external?: boolean | null | undefined;
  readonly children?:
    | readonly {
        readonly id?: string | undefined;
        readonly label: string;
        readonly href: string;
        readonly external?: boolean | null | undefined;
      }[]
    | null
    | undefined;
  readonly sourceKey?:
    | 'shop:sections'
    | 'blog:threads'
    | 'blog:tags'
    | 'pages:prefix'
    | 'specialists:cities'
    | 'collection'
    | null
    | undefined;
  readonly mode?: 'children' | 'inline' | null | undefined;
  readonly prefix?: string | null | undefined;
  readonly limit?: number | null | undefined;
  readonly collectionSlug?: string | null | undefined;
  readonly labelField?: string | null | undefined;
  readonly hrefTemplate?: string | null | undefined;
  readonly parentField?: string | null | undefined;
  readonly sort?: string | null | undefined;
}

/** Документ коллекции `Menus`. */
export interface MenuDoc {
  readonly id: string | number;
  readonly slug: string;
  readonly title: string;
  readonly items?: readonly MenuItemDoc[] | null | undefined;
}

/** Назначение меню по слотам в `SiteSettings.navigationSlots`. */
export interface SiteNavigationSettings {
  readonly headerMenu?: MenuDoc | string | number | null | undefined;
  readonly drawerMenu?: MenuDoc | string | number | null | undefined;
  readonly footerMenu?: MenuDoc | string | number | null | undefined;
}

/** Переопределение слотов меню на уровне страницы (`Page.navigation`). */
export interface PageNavigationOverrides {
  readonly headerMode?: PageSlotMode | null | undefined;
  readonly headerMenu?: MenuDoc | string | number | null | undefined;
  readonly drawerMode?: PageSlotMode | null | undefined;
  readonly drawerMenu?: MenuDoc | string | number | null | undefined;
  readonly footerMode?: PageSlotMode | null | undefined;
  readonly footerMenu?: MenuDoc | string | number | null | undefined;
}

/**
 * Проверяет безопасность URL в навигации.
 *
 * @remarks
 * Запрещает опасные схемы (`javascript:`, `data:`, `vbscript:`) и
 * protocol-relative адреса (`//evil.com`). Разрешает внутренние пути (`/about`),
 * якоря (`#stack`), `http://`, `https://`, `mailto:`, `tel:`.
 */
export function isSafeNavHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('//')) return false;
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return true;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('http://') ||
    lower.startsWith('https://') ||
    lower.startsWith('mailto:') ||
    lower.startsWith('tel:')
  ) {
    return true;
  }
  return false;
}

/**
 * Годится ли ссылка для `sitemap.xml`.
 *
 * @remarks
 * Только канонические внутренние пути `/...` без `#`-якоря и без внешних протоколов.
 */
export function isIndexableSitemapHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return false;
  if (trimmed.includes('#')) return false;
  return true;
}

/** Нормализация пути для сравнения и дедупликации (без хвостового слэша, кроме `/`). */
function normalizePath(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '/' || trimmed === '/home') return '/';
  return trimmed.replace(/\/+$/, '') || '/';
}

/** Конвертирует legacy `NavItem[]` (`mainNav` / `footerNav`) в единые узлы `NavNode[]`. */
export function legacyNavToNodes(items: readonly NavItem[]): NavNode[] {
  return items.map((item, idx) => {
    const children =
      item.children && item.children.length > 0
        ? item.children.map((child, childIdx) => ({
            id: `legacy-${idx}-${childIdx}-${child.href}`,
            label: child.label,
            href: child.href,
            ...(child.external ? { external: true } : {}),
          }))
        : undefined;
    return {
      id: `legacy-${idx}-${item.href}`,
      label: item.label,
      href: item.href,
      ...(item.external ? { external: true } : {}),
      ...(children ? { children } : {}),
    };
  });
}

/**
 * Возвращает содержимое слота: вычисленное CMS-дерево, либо legacy fallback (R10).
 */
export function resolveNavSlot(
  resolved: ResolvedSiteNavigation | null | undefined,
  slot: NavigationSlotName,
  legacyFallback: readonly NavItem[],
): ResolvedSlot {
  if (resolved) return resolved[slot];
  return { visible: true, items: legacyNavToNodes(legacyFallback) };
}

/**
 * Рекурсивно собирает канонические URL для `sitemap.xml` с дедупликацией.
 */
export function collectSitemapEntries(nodes: readonly NavNode[], baseUrl: string): SitemapEntry[] {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const byUrl = new Map<string, SitemapEntry>();
  const excluded = new Set<string>();

  const visit = (list: readonly NavNode[]) => {
    for (const node of list) {
      if (!node.external && node.href && isIndexableSitemapHref(node.href)) {
        const path = normalizePath(node.href);
        const url = path === '/' ? `${cleanBase}/` : `${cleanBase}${path}`;
        if (node.sitemap?.include === false) {
          excluded.add(url);
          byUrl.delete(url);
        } else if (!excluded.has(url)) {
          const prev = byUrl.get(url);
          const entry: SitemapEntry = {
            url,
            ...(node.sitemap?.lastModified
              ? { lastModified: node.sitemap.lastModified }
              : prev?.lastModified
                ? { lastModified: prev.lastModified }
                : {}),
            ...(node.sitemap?.priority !== undefined
              ? { priority: node.sitemap.priority }
              : prev?.priority !== undefined
                ? { priority: prev.priority }
                : {}),
            ...(node.sitemap?.changeFrequency !== undefined
              ? { changeFrequency: node.sitemap.changeFrequency }
              : prev?.changeFrequency !== undefined
                ? { changeFrequency: prev.changeFrequency }
                : {}),
          };
          byUrl.set(url, entry);
        }
      }
      if (node.children && node.children.length > 0) {
        visit(node.children);
      }
    }
  };

  visit(nodes);
  return Array.from(byUrl.values());
}

/**
 * Строит дерево `NavNode[]` из плоского списка записей с защитой от циклов и глубины.
 */
export function buildParentTree<T extends Record<string, unknown>>(
  rows: readonly T[],
  opts: {
    readonly idOf: (row: T) => string;
    readonly parentIdOf: (row: T) => string | null | undefined;
    readonly toNode: (row: T) => Omit<NavNode, 'children'>;
    readonly maxDepth?: number | undefined;
  },
): NavNode[] {
  const maxDepth = opts.maxDepth ?? MAX_NAV_DEPTH;
  const byId = new Map<string, T>();
  const childrenMap = new Map<string | null, T[]>();

  for (const row of rows) {
    const id = opts.idOf(row);
    if (!id) continue;
    byId.set(id, row);
  }

  for (const row of rows) {
    const id = opts.idOf(row);
    if (!id) continue;
    const rawParent = opts.parentIdOf(row);
    const parentKey = rawParent && byId.has(rawParent) && rawParent !== id ? rawParent : null;
    const bucket = childrenMap.get(parentKey) ?? [];
    bucket.push(row);
    childrenMap.set(parentKey, bucket);
  }

  const build = (
    parentKey: string | null,
    depth: number,
    visited: ReadonlySet<string>,
  ): NavNode[] => {
    const list = childrenMap.get(parentKey) ?? [];
    const out: NavNode[] = [];
    for (const row of list) {
      const id = opts.idOf(row);
      if (!id || visited.has(id)) continue;
      const nextVisited = new Set(visited);
      nextVisited.add(id);
      const base = opts.toNode(row);
      const kids = depth < maxDepth ? build(id, depth + 1, nextVisited) : [];
      out.push(kids.length > 0 ? { ...base, children: kids } : { ...base });
    }
    return out;
  };

  return build(null, 1, new Set());
}

/**
 * Подставляет поля `{field}` в шаблон URL и валидирует результат через {@link isSafeNavHref}.
 */
export function renderHrefTemplate(
  template: string,
  doc: Readonly<Record<string, unknown>>,
): string | null {
  const trimmedTemplate = template.trim();
  if (!trimmedTemplate) return null;

  let missing = false;
  const rendered = trimmedTemplate.replace(/\{([a-zA-Z0-9_.-]+)\}/g, (_match, rawKey: string) => {
    const parts = rawKey.split('.');
    let cursor: unknown = doc;
    for (const part of parts) {
      if (
        cursor &&
        typeof cursor === 'object' &&
        Object.prototype.hasOwnProperty.call(cursor, part)
      ) {
        cursor = (cursor as Record<string, unknown>)[part];
      } else {
        missing = true;
        return '';
      }
    }
    if (typeof cursor !== 'string' && typeof cursor !== 'number') {
      missing = true;
      return '';
    }
    const text = String(cursor);
    if (!text) {
      missing = true;
      return '';
    }
    return encodeURIComponent(text);
  });

  if (missing || !isSafeNavHref(rendered)) return null;
  return rendered;
}

/**
 * Находит идентификаторы активного узла и всех его предков в дереве навигации.
 */
export function findActiveTrail(
  nodes: readonly NavNode[],
  activeHref: string | undefined,
): Set<string> {
  const trail = new Set<string>();
  if (!activeHref) return trail;
  const target = normalizePath(activeHref);

  const search = (list: readonly NavNode[]): boolean => {
    for (const node of list) {
      const selfMatch = Boolean(node.href && normalizePath(node.href) === target);
      const childMatch = Boolean(node.children && search(node.children));
      if (selfMatch || childMatch) {
        trail.add(node.id);
        return true;
      }
    }
    return false;
  };

  search(nodes);
  return trail;
}

/**
 * Преобразует pathname в slug страницы коллекции `pages`, либо `null` для не-страничных путей.
 */
export function pageSlugFromPath(pathname: string | null | undefined): string | null {
  if (!pathname) return null;
  const clean = pathname.split('?')[0]?.split('#')[0]?.trim() ?? '';
  if (!clean || !clean.startsWith('/')) return null;

  const normalized = normalizePath(clean);
  if (normalized === '/') return 'home';

  for (const prefix of NON_PAGE_PREFIXES) {
    if (normalized === prefix || normalized.startsWith(`${prefix}/`)) return null;
  }

  return normalized.slice(1) || 'home';
}
