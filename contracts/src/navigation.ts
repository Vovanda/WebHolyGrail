/**
 * Единая модель навигации сайта: узел дерева, слоты, шаблоны URL и сбор sitemap.
 *
 * @remarks
 * Чистый модуль без I/O и без зависимостей от Payload/Next (R3, R11).
 * Один атом {@link NavNode} обслуживает шапку, боковое меню, подвал,
 * контекстное дерево (`SideTreePanel`) и `sitemap.xml`.
 */

import type { NavItem } from './globals';
import { isModuleEnabled, moduleOfBlock, RESERVED_ROUTES } from './modules';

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

/** Сторона расположения контекстной боковой панели. */
export type ContextPanelSide = 'left' | 'right';

/** Режим контекстной панели на странице статьи блога. */
export type ArticleContextMode = 'auto' | 'headings' | 'thread' | 'off';

/** Режим контекстной панели на странице серии или обычной странице. */
export type SimpleContextMode = 'auto' | 'off';

/** Настройки контекстной панели по типам страниц в `SiteSettings.navigationSlots`. */
export interface SiteContextPanelSettings {
  readonly side?: ContextPanelSide | null | undefined;
  readonly articles?: ArticleContextMode | null | undefined;
  readonly threads?: SimpleContextMode | null | undefined;
  readonly pages?: SimpleContextMode | null | undefined;
}

/** Вычисленная контекстная боковая панель (`SideTreePanel`) для текущего маршрута. */
export interface ResolvedContextPanel {
  readonly visible: boolean;
  readonly title: string;
  readonly side: ContextPanelSide;
  readonly items: readonly NavNode[];
}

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
  readonly contextPanel?: ResolvedContextPanel | undefined;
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
  readonly sidebarMenu?: MenuDoc | string | number | null | undefined;
  readonly contextPanel?: SiteContextPanelSettings | null | undefined;
}

/** Переопределение слотов меню на уровне страницы (`Page.navigation`). */
export interface PageNavigationOverrides {
  readonly headerMode?: PageSlotMode | null | undefined;
  readonly headerMenu?: MenuDoc | string | number | null | undefined;
  readonly drawerMode?: PageSlotMode | null | undefined;
  readonly drawerMenu?: MenuDoc | string | number | null | undefined;
  readonly footerMode?: PageSlotMode | null | undefined;
  readonly footerMenu?: MenuDoc | string | number | null | undefined;
  readonly sidebarMode?: PageSlotMode | null | undefined;
  readonly sidebarMenu?: MenuDoc | string | number | null | undefined;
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

/**
 * Конвертирует legacy `NavItem[]` (`mainNav` / `footerNav`) в единые узлы `NavNode[]`.
 * Отбрасывает пустые подписи, пустые и небезопасные адреса (`isSafeNavHref`).
 */
export function legacyNavToNodes(items: readonly NavItem[]): NavNode[] {
  const out: NavNode[] = [];
  items.forEach((item, idx) => {
    const label = item?.label?.trim() ?? '';
    const href = item?.href?.trim() ?? '';
    if (!label || !href || !isSafeNavHref(href)) return;

    const children: NavNode[] = [];
    (item.children ?? []).forEach((child, childIdx) => {
      const cLabel = child?.label?.trim() ?? '';
      const cHref = child?.href?.trim() ?? '';
      if (!cLabel || !cHref || !isSafeNavHref(cHref)) return;
      children.push({
        id: `legacy-${idx}-${childIdx}-${cHref}`,
        label: cLabel,
        href: cHref,
        ...(child.external ? { external: true } : {}),
      });
    });

    out.push({
      id: `legacy-${idx}-${href}`,
      label,
      href,
      ...(item.external ? { external: true } : {}),
      ...(children.length > 0 ? { children } : {}),
    });
  });
  return out;
}

/**
 * Рекурсивно считает общее число узлов в дереве `NavNode[]` (включая вложенные `children`).
 */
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

const CYRILLIC_TO_LATIN: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

/**
 * Превращает текст заголовка (включая кириллицу) в безопасный URL-якорь.
 */
export function slugifyHeading(text: string): string {
  const lower = text.trim().toLowerCase();
  if (!lower) return 'section';

  let transliterated = '';
  for (const char of lower) {
    transliterated += Object.prototype.hasOwnProperty.call(CYRILLIC_TO_LATIN, char)
      ? CYRILLIC_TO_LATIN[char]
      : char;
  }

  const slug = transliterated.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

  return slug || 'section';
}

/**
 * Создаёт генератор уникальных id для заголовков в пределах одного документа.
 *
 * @remarks
 * Один и тот же алгоритм используется в CMS (`extractLexicalHeadings`) и при
 * рендере (`LexicalRenderer`), чтобы ссылки оглавления всегда совпадали с `id`.
 */
export function createHeadingIdResolver(): (text: string) => string {
  const counts = new Map<string, number>();
  return (text: string) => {
    const base = slugifyHeading(text);
    const seen = (counts.get(base) ?? 0) + 1;
    counts.set(base, seen);
    return seen === 1 ? base : `${base}-${seen}`;
  };
}

interface LexicalLikeNode {
  readonly type?: string;
  readonly tag?: string;
  readonly text?: string;
  readonly children?: ReadonlyArray<LexicalLikeNode>;
}

function collectPlainText(node: LexicalLikeNode | undefined): string {
  if (!node) return '';
  if (typeof node.text === 'string') return node.text;
  if (!Array.isArray(node.children)) return '';
  return node.children.map(collectPlainText).join('');
}

/**
 * Извлекает оглавление (`h2` / `h3` / `h4`) из Lexical AST в виде дерева `NavNode[]`.
 *
 * @remarks
 * Обходит дерево рекурсивно (кроме встроенных `block`-узлов), чтобы заголовки
 * внутри цитат/контейнеров тоже попадали в оглавление и совпадали по `id` с
 * `LexicalRenderer`.
 */
export function extractLexicalHeadings(value: unknown): NavNode[] {
  const root = (value as { root?: LexicalLikeNode } | null | undefined)?.root;
  const children = root?.children;
  if (!Array.isArray(children) || children.length === 0) return [];

  const resolveId = createHeadingIdResolver();
  type MutableNavNode = {
    id: string;
    label: string;
    href: string;
    sitemap: NavSitemapMeta;
    children?: NavNode[];
  };
  const out: MutableNavNode[] = [];
  let lastH2: MutableNavNode | null = null;
  let lastH3: MutableNavNode | null = null;

  const visit = (nodes: ReadonlyArray<LexicalLikeNode>): void => {
    for (const node of nodes) {
      if (!node || node.type === 'block') continue;
      if (node.type === 'heading') {
        const tag = (node.tag ?? 'h2').toLowerCase();
        if (tag === 'h2' || tag === 'h3' || tag === 'h4') {
          const label = collectPlainText(node).replace(/\s+/g, ' ').trim();
          if (label) {
            const anchor = resolveId(label);
            const item: MutableNavNode = {
              id: `heading:${anchor}`,
              label,
              href: `#${anchor}`,
              sitemap: { include: false },
            };

            if (tag === 'h2') {
              out.push(item);
              lastH2 = item;
              lastH3 = null;
            } else if (tag === 'h3') {
              if (lastH2) {
                if (!lastH2.children) lastH2.children = [];
                lastH2.children.push(item);
              } else {
                out.push(item);
              }
              lastH3 = item;
            } else {
              // h4 -> под последний h3, иначе под последний h2, иначе в корень
              const parent = lastH3 ?? lastH2;
              if (parent) {
                if (!parent.children) parent.children = [];
                parent.children.push(item);
              } else {
                out.push(item);
              }
            }
          }
        }
        continue;
      }
      if (Array.isArray(node.children) && node.children.length > 0) {
        visit(node.children);
      }
    }
  };

  visit(children);

  return out;
}

const VALID_SECTION_ANCHOR_RE = /^[a-zA-Z][a-zA-Z0-9_-]*$/;

/** Блоки, для которых авто-якорь не генерируется без явного `anchor`/`blockName`. */
const AUTO_ANCHOR_EXCLUDED_TYPES = new Set([
  'request-form',
  'hero',
  'hero-split',
  'hero-cinematic',
  'separator',
  'spacer',
  'divider',
  'wave-divider',
  'cta-banner',
]);

function pickString(block: Readonly<Record<string, unknown>>, keys: readonly string[]): string {
  for (const key of keys) {
    const val = block[key];
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed) return trimmed;
    }
  }
  return '';
}

function explicitSectionAnchor(block: Readonly<Record<string, unknown>>): string | null {
  const rawAnchor = block['anchor'] ?? block['blockName'];
  if (typeof rawAnchor !== 'string') return null;
  const trimmed = rawAnchor.trim();
  return VALID_SECTION_ANCHOR_RE.test(trimmed) ? trimmed : null;
}

export interface ResolvedPageSectionAnchor {
  /** Индекс блока в массиве `page.blocks`. */
  readonly index: number;
  /** Уникальный валидный латинский HTML `id` (без `#`). */
  readonly anchor: string;
  /** Подпись для меню «На этой странице». */
  readonly label: string;
}

/**
 * Вычисляет стабильные `id` для всех содержательных секций страницы.
 *
 * @remarks
 * Один и тот же алгоритм используется в CMS (`extractPageSectionHeadings`) и при
 * рендере страницы (`[[...slug]]/page.tsx`), чтобы пункты «На этой странице» всегда
 * совпадали с DOM `id`. Явный `anchor`/`blockName` имеет приоритет над авто-якорем.
 */
export function resolvePageSectionAnchors(
  blocks: readonly Record<string, unknown>[] | null | undefined,
  toggles?: Readonly<Record<string, boolean | undefined>>,
): ResolvedPageSectionAnchor[] {
  if (!Array.isArray(blocks) || blocks.length === 0) return [];

  const isBlockSkipped = (block: Record<string, unknown>): boolean => {
    const blockType = typeof block['blockType'] === 'string' ? block['blockType'] : '';
    if (blockType === 'request-form') return true;
    if (toggles && blockType && !isModuleEnabled(toggles, moduleOfBlock(blockType))) {
      return true;
    }
    return false;
  };

  // Сначала резервируем явные латинские якоря, чтобы авто-генерация не перебивала их.
  const reservedExplicit = new Set<string>();
  for (const block of blocks) {
    if (!block || typeof block !== 'object') continue;
    if (isBlockSkipped(block)) continue;
    const explicit = explicitSectionAnchor(block);
    if (explicit) reservedExplicit.add(explicit);
  }

  const seen = new Set<string>();
  const out: ResolvedPageSectionAnchor[] = [];

  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index];
    if (!block || typeof block !== 'object') continue;
    if (isBlockSkipped(block)) continue;
    const blockType = typeof block['blockType'] === 'string' ? block['blockType'] : '';

    const explicit = explicitSectionAnchor(block);
    if (explicit) {
      if (seen.has(explicit)) continue;
      seen.add(explicit);
      const label = pickString(block, ['heading', 'title', 'eyebrow']) || explicit;
      out.push({ index, anchor: explicit, label });
      continue;
    }

    if (AUTO_ANCHOR_EXCLUDED_TYPES.has(blockType)) continue;
    const headingText = pickString(block, ['heading', 'title']);
    if (!headingText) continue;

    const rawBase = slugifyHeading(headingText);
    const base = /^[a-zA-Z]/.test(rawBase) ? rawBase : `s-${rawBase}`;
    let candidate = base;
    let suffix = 2;
    while (seen.has(candidate) || reservedExplicit.has(candidate)) {
      candidate = `${base}-${suffix++}`;
    }
    seen.add(candidate);
    out.push({ index, anchor: candidate, label: headingText });
  }

  return out;
}

/**
 * Извлекает якоря секций страницы (`anchor`/`blockName` и авто-якоря по заголовку) в `NavNode[]`.
 */
export function extractPageSectionHeadings(
  blocks: readonly Record<string, unknown>[] | null | undefined,
  toggles?: Readonly<Record<string, boolean | undefined>>,
): NavNode[] {
  return resolvePageSectionAnchors(blocks, toggles).map(({ anchor, label }) => ({
    id: `section:${anchor}`,
    label,
    href: `#${anchor}`,
    sitemap: { include: false },
  }));
}
