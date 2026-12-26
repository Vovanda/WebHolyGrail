import { countNavNodes, type NavNode } from 'contracts';

/** Максимум пунктов во вложенном подменю (2-й уровень и глубже): подменю не должно становиться полотном. */
export const SUBMENU_MAX_ITEMS = 12;

/** Порог узлов в боковом дереве SideTreePanel, начиная с которого появляется поле быстрого фильтра. */
export const TREE_FILTER_MIN_NODES = 20;

/** Размер порции для плоских списков листьев в группе SideTreePanel (кнопка «Показать ещё»). */
export const TREE_FLAT_PAGE_SIZE = 15;

/** Нормализует внутренний путь для сравнения активного пункта меню. */
export function normalizeMenuPath(raw: string | undefined): string | null {
  if (!raw) return null;
  const clean = raw.split('?')[0]?.split('#')[0]?.trim() ?? '';
  if (!clean || !clean.startsWith('/')) return null;
  if (clean === '/' || clean === '/home') return '/';
  return clean.replace(/\/+$/, '') || '/';
}

/** Проверяет, совпадает ли ссылка пункта меню с текущим путём (якорные ссылки `/#section` не матчат всю страницу). */
export function isMenuHrefActive(
  href: string | undefined,
  currentPath: string | undefined,
): boolean {
  if (!href || href.includes('#')) return false;
  const target = normalizeMenuPath(href);
  const current = normalizeMenuPath(currentPath);
  if (!target || !current) return false;
  return target === current;
}

/**
 * Если ссылка ведёт на якорь на текущей странице (`#section` или `/#section` на `/`),
 * возвращает короткий фрагмент `#section` для нативного `<a>` (без лишнего Next.js RSC-запроса).
 * Для ссылок на другие маршруты или без якоря возвращает `null`.
 */
export function toSamePageHashHref(
  href: string | undefined,
  currentPath: string | undefined,
): string | null {
  if (!href) return null;
  const trimmed = href.trim();
  const hashIdx = trimmed.indexOf('#');
  if (hashIdx === -1 || hashIdx === trimmed.length - 1) return null;
  const fragment = trimmed.slice(hashIdx);
  if (hashIdx === 0) return fragment;
  const beforeHash = trimmed.slice(0, hashIdx);
  if (beforeHash.includes('?')) return null;
  const targetPath = normalizeMenuPath(beforeHash);
  const activePath = normalizeMenuPath(currentPath);
  if (!targetPath || !activePath || targetPath !== activePath) return null;
  return fragment;
}

/**
 * Ограничивает длину вложенного подменю по правилу «полотном может быть только меню 1-го уровня».
 *
 * @remarks
 * Если текущая активная страница находится глубже `limit`, она поднимается в видимый срез
 * на место последнего элемента, чтобы пользователь всегда видел, где находится.
 */
export function sliceSubmenuItems(
  items: readonly NavNode[],
  currentPath: string | undefined,
  limit: number = SUBMENU_MAX_ITEMS,
): { readonly visible: readonly NavNode[]; readonly overflowCount: number } {
  if (limit <= 0 || items.length <= limit) {
    return { visible: items, overflowCount: 0 };
  }
  const activeIdx = items.findIndex((item) => isMenuHrefActive(item.href, currentPath));
  const head = items.slice(0, limit);
  const visible = activeIdx >= limit ? [...head.slice(0, limit - 1), items[activeIdx]!] : head;
  return {
    visible,
    overflowCount: items.length - visible.length,
  };
}

/** Рекурсивно считает общее число узлов в дереве `NavNode[]` (единый канон из `contracts`). */
export const countTreeNodes = countNavNodes;

/**
 * Фильтрует дерево `NavNode[]` по подстроке (без учёта регистра).
 * Если совпал сам узел-родитель, сохраняет всю его ветку; иначе сохраняет только совпавших потомков.
 */
export function filterTreeNodes(nodes: readonly NavNode[], rawQuery: string): NavNode[] {
  const q = rawQuery.trim().toLocaleLowerCase();
  if (!q) return [...nodes];

  const out: NavNode[] = [];
  for (const node of nodes) {
    const selfMatch = node.label.toLocaleLowerCase().includes(q);
    if (selfMatch) {
      out.push(node);
      continue;
    }
    if (node.children && node.children.length > 0) {
      const filteredChildren = filterTreeNodes(node.children, q);
      if (filteredChildren.length > 0) {
        out.push({ ...node, children: filteredChildren });
      }
    }
  }
  return out;
}
