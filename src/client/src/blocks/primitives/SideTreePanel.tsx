'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { findActiveTrail, type NavNode } from 'contracts';

import { SidePanel } from './SidePanel';
import { notifyLinkNavigation } from './SidePanel/panel-dock';
import { isDockedLayout } from './SidePanel/panel-layout';

/** Собирает все якорные id (`#section` -> `section`) из дерева навигации. */
function collectAnchorIds(nodes: readonly NavNode[]): string[] {
  const out: string[] = [];
  const walk = (list: readonly NavNode[]) => {
    for (const node of list) {
      if (node.href?.startsWith('#') && node.href.length > 1) {
        out.push(node.href.slice(1));
      }
      if (node.children?.length) walk(node.children);
    }
  };
  walk(nodes);
  return out;
}

/** Отслеживает текущий видимый заголовок на странице для подсветки TOC в `SideTreePanel`. */
function useActiveAnchor(nodes: readonly NavNode[]): string | undefined {
  const anchorIds = useMemo(() => collectAnchorIds(nodes), [nodes]);
  const [activeHash, setActiveHash] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (anchorIds.length === 0) {
      setActiveHash(undefined);
      return;
    }

    const syncHash = () => {
      const hash = window.location.hash;
      if (hash && anchorIds.includes(hash.slice(1))) {
        setActiveHash(hash);
      }
    };
    syncHash();
    window.addEventListener('hashchange', syncHash);

    if (typeof IntersectionObserver === 'undefined') {
      return () => window.removeEventListener('hashchange', syncHash);
    }

    const visible = new Set<string>();
    const elements = anchorIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);

    if (elements.length === 0) {
      return () => window.removeEventListener('hashchange', syncHash);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const firstVisible = anchorIds.find((id) => visible.has(id));
        if (firstVisible) {
          setActiveHash(`#${firstVisible}`);
        }
      },
      { rootMargin: '-80px 0px -65% 0px', threshold: 0 },
    );

    for (const el of elements) observer.observe(el);
    return () => {
      observer.disconnect();
      window.removeEventListener('hashchange', syncHash);
    };
  }, [anchorIds]);

  return activeHash;
}

/**
 * Универсальное дерево навигации внутри push-`SidePanel` (R9).
 *
 * @remarks
 * Не знает о предмете (каталог магазина, оглавление статьи, разделы треда):
 * принимает массив {@link NavNode}, раскрывает активную ветку по `activeHref`
 * и помечает текущий пункт `aria-current="page"`. На мобильном экране
 * закрывает панель после перехода по ссылке.
 */
export function SideTreePanel({
  nodes,
  activeHref,
  title,
  icon,
  ariaLabel,
  side = 'right',
  width = 'min(22rem, 88vw)',
  keepOpenOnDesktop = true,
  open,
  onOpenChange,
  trigger,
  partPrefix = 'tree',
  defaultOpenRoots = false,
  manageHistory,
}: {
  readonly nodes: readonly NavNode[];
  readonly activeHref?: string | undefined;
  readonly title: string;
  readonly icon?: ReactNode | undefined;
  readonly ariaLabel: string;
  readonly side?: 'left' | 'right' | undefined;
  readonly width?: string | undefined;
  readonly keepOpenOnDesktop?: boolean | undefined;
  readonly open?: boolean | undefined;
  readonly onOpenChange?: ((next: boolean) => void) | undefined;
  readonly trigger: (api: { readonly open: () => void; readonly isOpen: boolean }) => ReactNode;
  readonly partPrefix?: string | undefined;
  readonly defaultOpenRoots?: boolean | undefined;
  readonly manageHistory?: boolean | undefined;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const activeAnchor = useActiveAnchor(nodes);
  const isControlled = open !== undefined;
  const currentOpen = isControlled ? open : ownOpen;
  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!isControlled) setOwnOpen(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );
  const trail = useMemo(() => findActiveTrail(nodes, activeHref), [nodes, activeHref]);
  if (nodes.length === 0) return null;

  return (
    <SidePanel
      side={side}
      width={width}
      title={title}
      icon={icon}
      keepOpenOnDesktop={keepOpenOnDesktop}
      manageHistory={manageHistory}
      open={currentOpen}
      onOpenChange={handleOpenChange}
      trigger={trigger}
    >
      <nav
        data-part={`${partPrefix}-tree`}
        aria-label={ariaLabel}
        onClick={(e) => {
          if ((e.target as Element).closest('a[href]') && !isDockedLayout()) {
            // Закрываем через автомат с reason='link', без window.history.back(),
            // чтобы не отменять переход Next.js <Link> и якорные прыжки #section.
            if (!notifyLinkNavigation(side)) {
              handleOpenChange(false);
            }
          }
        }}
      >
        <TreeNodes
          nodes={nodes}
          trail={trail}
          activeHref={activeHref}
          activeAnchor={activeAnchor}
          partPrefix={partPrefix}
          depth={0}
          defaultOpenRoots={defaultOpenRoots}
        />
      </nav>
    </SidePanel>
  );
}

function normalizeTreePath(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const clean = raw.split('?')[0]?.split('#')[0]?.trim() ?? '';
  if (!clean) return undefined;
  if (clean === '/' || clean === '/home') return '/';
  return clean.replace(/\/+$/, '') || '/';
}

function TreeBranch({
  node,
  labelNode,
  trail,
  activeHref,
  activeAnchor,
  partPrefix,
  depth,
  defaultOpenRoots,
}: {
  readonly node: NavNode;
  readonly labelNode: ReactNode;
  readonly trail: ReadonlySet<string>;
  readonly activeHref?: string | undefined;
  readonly activeAnchor?: string | undefined;
  readonly partPrefix: string;
  readonly depth: number;
  readonly defaultOpenRoots: boolean;
}) {
  const isAnchorBranch =
    Boolean(node.href?.startsWith('#')) ||
    Boolean(node.children?.some((child) => child.href?.startsWith('#')));
  const shouldOpen = (defaultOpenRoots && (depth === 0 || isAnchorBranch)) || trail.has(node.id);
  const [expanded, setExpanded] = useState(shouldOpen);

  // При клиентском переходе по <Link> на другую страницу/статью раскрываем
  // активную ветку (убираем залипание начального useState).
  useEffect(() => {
    if (trail.has(node.id) || (defaultOpenRoots && isAnchorBranch)) {
      setExpanded(true);
    }
  }, [activeHref, trail, node.id, defaultOpenRoots, isAnchorBranch]);

  return (
    <>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={`${expanded ? 'Свернуть' : 'Развернуть'}: ${node.label}`}
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex h-8 w-6 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-hover hover:text-ink active:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ChevronRight
            size={14}
            aria-hidden="true"
            className={`transition-transform ${expanded ? 'rotate-90' : ''}`}
          />
        </button>
        {labelNode}
      </div>
      {expanded && (
        <TreeNodes
          nodes={node.children ?? []}
          trail={trail}
          activeHref={activeHref}
          activeAnchor={activeAnchor}
          partPrefix={partPrefix}
          depth={depth + 1}
          defaultOpenRoots={defaultOpenRoots}
        />
      )}
    </>
  );
}

/** Внутренний рекурсивный список узлов (экспортируется для SSR unit-тестов). */
export function TreeNodes({
  nodes,
  trail,
  activeHref,
  activeAnchor,
  partPrefix,
  depth,
  defaultOpenRoots = false,
}: {
  readonly nodes: readonly NavNode[];
  readonly trail: ReadonlySet<string>;
  readonly activeHref?: string | undefined;
  readonly activeAnchor?: string | undefined;
  readonly partPrefix: string;
  readonly depth: number;
  readonly defaultOpenRoots?: boolean | undefined;
}) {
  const normalizedActive = normalizeTreePath(activeHref);

  return (
    <ul
      className={
        depth > 0 ? 'ml-[11.5px] mt-1 space-y-0.5 border-l border-border pl-2.5' : 'space-y-1'
      }
    >
      {nodes.map((node, index) => {
        const isAnchor = Boolean(node.href?.startsWith('#'));
        const normalizedHref = isAnchor ? undefined : normalizeTreePath(node.href);
        const isActiveRoute = Boolean(normalizedHref && normalizedActive === normalizedHref);
        const isActiveAnchor = Boolean(isAnchor && activeAnchor && node.href === activeAnchor);
        const isActive = isActiveRoute || isActiveAnchor;
        const hasChildren = Boolean(node.children && node.children.length > 0);
        const isRootGroup = depth === 0 && hasChildren;
        const isGroupHeading = isRootGroup && !node.href;

        const content = (
          <>
            <span className="min-w-0 leading-snug">{node.label}</span>
            {node.badge !== undefined && (
              <span className="shrink-0 tabular-nums text-xs text-muted">{node.badge}</span>
            )}
          </>
        );
        const rowClass = isGroupHeading
          ? 'flex min-h-9 flex-1 items-center justify-between gap-2 px-2 text-xs font-semibold uppercase tracking-wider text-muted'
          : `relative flex min-h-10 flex-1 items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-sm transition-colors hover:bg-surface-hover active:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent ${
              isActive
                ? "bg-accent-soft font-semibold text-accent-ink before:content-[''] before:absolute before:left-0 before:inset-y-1.5 before:w-0.5 before:rounded-full before:bg-accent"
                : isRootGroup
                  ? 'font-semibold text-ink'
                  : 'text-ink'
            }`;
        const labelNode = node.href ? (
          isAnchor ? (
            <a
              href={node.href}
              data-part={`${partPrefix}-node`}
              aria-current={isActive ? 'location' : undefined}
              className={rowClass}
            >
              {content}
            </a>
          ) : (
            <Link
              href={node.href}
              data-part={`${partPrefix}-node`}
              target={node.external ? '_blank' : undefined}
              rel={node.external ? 'noopener noreferrer' : undefined}
              aria-current={isActive ? 'page' : undefined}
              className={rowClass}
            >
              {content}
            </Link>
          )
        ) : (
          <span
            data-part={`${partPrefix}-${isGroupHeading ? 'group' : 'node'}`}
            className={rowClass}
          >
            {content}
          </span>
        );

        const groupSeparatorClass =
          isRootGroup && index > 0 ? 'mx-1 mt-3 border-t border-border pt-3' : undefined;

        return (
          <li key={node.id} className={groupSeparatorClass}>
            {hasChildren ? (
              <TreeBranch
                node={node}
                labelNode={labelNode}
                trail={trail}
                activeHref={activeHref}
                activeAnchor={activeAnchor}
                partPrefix={partPrefix}
                depth={depth}
                defaultOpenRoots={defaultOpenRoots}
              />
            ) : (
              <div className="flex items-center gap-1">
                <span className="w-6 shrink-0" aria-hidden="true" />
                {labelNode}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
