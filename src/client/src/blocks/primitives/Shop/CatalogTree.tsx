'use client';

import { CATALOG_HREF, type NavNode, type SectionNode } from 'contracts';
import { useEffect, useMemo, useState } from 'react';

import { SideTreePanel } from '../SideTreePanel';
import { getDesktopCatalogOpen, setDesktopCatalogOpen } from './panel-memory';

function sectionsToNavNodes(nodes: readonly SectionNode[]): NavNode[] {
  return nodes.map((node) => ({
    id: node.slug,
    label: node.title,
    href: `${CATALOG_HREF}/${node.slug}`,
    badge: String(node.count),
    ...(node.children.length > 0 ? { children: sectionsToNavNodes(node.children) } : {}),
  }));
}

/**
 * Панель «Каталог» справа: дерево разделов со счётом позиций поверх `SideTreePanel`.
 *
 * @remarks
 * Боковая панель сдвигает страницу (`SidePanel`, push), как фильтр слева -
 * фильтры слева, каталог справа. На ПК панель не закрывается и не моргает
 * при переключении разделов; на узком экране после выбора раздела она закрывается.
 *
 * Части: `catalog-toggle` - кнопка, `catalog-tree` - дерево, `catalog-node` - раздел.
 */
export function CatalogTree({
  tree,
  current,
}: {
  readonly tree: readonly SectionNode[];
  /** Путь до текущего раздела - раскрыт и отмечен. */
  readonly current?: readonly string[] | undefined;
}) {
  const [drawerOpen, setDrawerOpen] = useState(() => getDesktopCatalogOpen());
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/shop')) {
        setDesktopCatalogOpen(false);
      }
    };
  }, []);

  const navNodes = useMemo(() => sectionsToNavNodes(tree), [tree]);
  if (navNodes.length === 0) return null;
  const here = current?.[current.length - 1];

  const handleOpenChange = (nextOpen: boolean) => {
    setDrawerOpen(nextOpen);
    setDesktopCatalogOpen(nextOpen);
  };

  return (
    <SideTreePanel
      nodes={navNodes}
      activeHref={here ? `${CATALOG_HREF}/${here}` : undefined}
      side="right"
      width="min(22rem, 88vw)"
      title="Каталог"
      icon={
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M4 6h16M4 12h16M4 18h10"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      }
      ariaLabel="Разделы каталога"
      partPrefix="catalog"
      keepOpenOnDesktop
      open={drawerOpen}
      onOpenChange={handleOpenChange}
      trigger={({ open: show, isOpen }) => (
        <button
          type="button"
          onClick={show}
          data-part="catalog-toggle"
          aria-expanded={isOpen}
          aria-label="Каталог"
          className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center gap-2 rounded-lg border border-border-strong px-3 sm:px-4 text-sm font-medium text-ink transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-accent"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M4 6h16M4 12h16M4 18h10"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          {/* На узком экране - одна иконка: строке поиска нужна ширина. */}
          <span className="hidden sm:inline">Каталог</span>
        </button>
      )}
    />
  );
}
