'use client';

import Link from 'next/link';
import { ChevronRight, Search, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { findActiveTrail, type NavNode } from 'contracts';

import { triggerAnchorJumpHighlight } from '@/lib/anchor-highlight';
import {
  countTreeNodes,
  filterTreeNodes,
  normalizeMenuPath,
  TREE_FILTER_MIN_NODES,
  TREE_FLAT_PAGE_SIZE,
} from '@/lib/menu-limits';
import { SMOOTH_JUMP_EVENT } from './SmoothJump';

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
function useActiveAnchor(
  nodes: readonly NavNode[],
): readonly [string | undefined, (hash: string) => void] {
  const anchorIds = useMemo(() => collectAnchorIds(nodes), [nodes]);
  const [activeHash, setActiveHash] = useState<string | undefined>(undefined);
  // Короткая защёлка после явного клика по якорю, чтобы IntersectionObserver
  // во время плавного прыжка (~600ms) не перебивал выделение на предыдущую секцию.
  const manualLockUntilRef = useRef(0);

  const selectAnchor = useCallback((hash: string) => {
    manualLockUntilRef.current = Date.now() + 950;
    setActiveHash(hash);
  }, []);

  useEffect(() => {
    if (anchorIds.length === 0) {
      setActiveHash(undefined);
      return;
    }

    const resolveMatchingAnchor = (rawHash: string): string | null => {
      if (!rawHash || rawHash.length < 2) return null;
      const rawId = rawHash.slice(1);
      if (anchorIds.includes(rawId)) return `#${rawId}`;
      try {
        const decoded = decodeURIComponent(rawId);
        if (anchorIds.includes(decoded)) return `#${decoded}`;
      } catch {
        // некорректный percent-encoding — игнорируем
      }
      return null;
    };

    const syncHash = (highlight: boolean) => {
      const matched = resolveMatchingAnchor(window.location.hash);
      if (matched) {
        selectAnchor(matched);
        if (highlight) triggerAnchorJumpHighlight(matched);
      }
    };
    syncHash(false);
    const onHashChange = () => syncHash(true);
    const onSmoothJump = (e: Event) => {
      const hash = (e as CustomEvent<{ hash?: string }>).detail?.hash;
      const matched = hash ? resolveMatchingAnchor(hash) : null;
      if (matched) {
        selectAnchor(matched);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener(SMOOTH_JUMP_EVENT, onSmoothJump);

    if (typeof IntersectionObserver === 'undefined') {
      return () => {
        window.removeEventListener('hashchange', onHashChange);
        window.removeEventListener(SMOOTH_JUMP_EVENT, onSmoothJump);
      };
    }

    const visible = new Set<string>();
    const elements = anchorIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);

    if (elements.length === 0) {
      return () => {
        window.removeEventListener('hashchange', onHashChange);
        window.removeEventListener(SMOOTH_JUMP_EVENT, onSmoothJump);
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        if (Date.now() < manualLockUntilRef.current) return;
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
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener(SMOOTH_JUMP_EVENT, onSmoothJump);
    };
  }, [anchorIds, selectAnchor]);

  return [activeHash, selectAnchor] as const;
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
  const [filterQuery, setFilterQuery] = useState('');
  const [activeAnchor, selectActiveAnchor] = useActiveAnchor(nodes);

  // При переходе на другой маршрут сбрасываем локальный фильтр, чтобы новая страница
  // не открывалась с отфильтрованным деревом от предыдущего раздела.
  useEffect(() => {
    setFilterQuery('');
  }, [activeHref]);
  const isControlled = open !== undefined;
  const currentOpen = isControlled ? open : ownOpen;
  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!isControlled) setOwnOpen(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );
  const totalNodes = useMemo(() => countTreeNodes(nodes), [nodes]);
  const showFilter = totalNodes >= TREE_FILTER_MIN_NODES;
  const trimmedQuery = filterQuery.trim();
  const visibleNodes = useMemo(
    () => (showFilter && trimmedQuery ? filterTreeNodes(nodes, trimmedQuery) : nodes),
    [showFilter, trimmedQuery, nodes],
  );
  const trail = useMemo(
    () => findActiveTrail(visibleNodes, activeHref),
    [visibleNodes, activeHref],
  );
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
      {showFilter && (
        <div className="relative mb-3">
          <Search
            size={14}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && filterQuery) {
                e.stopPropagation();
                setFilterQuery('');
              }
            }}
            data-part={`${partPrefix}-filter`}
            aria-label="Поиск по разделу"
            placeholder="Найти в списке..."
            className="w-full min-h-10 rounded-md border border-border bg-bg pl-8 pr-8 text-sm text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent"
          />
          {filterQuery && (
            <button
              type="button"
              onClick={() => setFilterQuery('')}
              aria-label="Очистить поиск"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded text-muted hover:bg-surface-hover hover:text-ink"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      <nav
        data-part={`${partPrefix}-tree`}
        aria-label={ariaLabel}
        onClick={(e) => {
          const anchorEl = (e.target as Element).closest<HTMLAnchorElement>('a[href]');
          if (!anchorEl) return;
          const rawHref = anchorEl.getAttribute('href') ?? '';
          if (rawHref.startsWith('#') && rawHref.length > 1) {
            selectActiveAnchor(rawHref);
            if (!document.documentElement.hasAttribute('data-smooth-jump')) {
              triggerAnchorJumpHighlight(rawHref);
            }
          }
          if (!isDockedLayout()) {
            // Закрываем через автомат с reason='link', без window.history.back(),
            // чтобы не отменять переход Next.js <Link> и якорные прыжки #section.
            if (!notifyLinkNavigation(side)) {
              handleOpenChange(false);
            }
          }
        }}
      >
        {visibleNodes.length > 0 ? (
          <TreeNodes
            nodes={visibleNodes}
            trail={trail}
            activeHref={activeHref}
            activeAnchor={activeAnchor}
            partPrefix={partPrefix}
            depth={0}
            defaultOpenRoots={defaultOpenRoots}
            forceExpand={Boolean(trimmedQuery)}
          />
        ) : (
          <p className="px-2 py-3 text-sm text-muted">Ничего не найдено</p>
        )}
      </nav>
    </SidePanel>
  );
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
  forceExpand = false,
}: {
  readonly node: NavNode;
  readonly labelNode: ReactNode;
  readonly trail: ReadonlySet<string>;
  readonly activeHref?: string | undefined;
  readonly activeAnchor?: string | undefined;
  readonly partPrefix: string;
  readonly depth: number;
  readonly defaultOpenRoots: boolean;
  readonly forceExpand?: boolean | undefined;
}) {
  const isAnchorBranch =
    Boolean(node.href?.startsWith('#')) ||
    Boolean(node.children?.some((child) => child.href?.startsWith('#')));
  const shouldOpen = (defaultOpenRoots && (depth === 0 || isAnchorBranch)) || trail.has(node.id);
  const [expanded, setExpanded] = useState(shouldOpen);

  // При клиентском переходе по <Link> на другую страницу/статью раскрываем
  // активную ветку (убираем залипание начального useState). `forceExpand` намеренно
  // не записываем в `expanded`, чтобы после очистки поиска ветки возвращались в исходное состояние.
  useEffect(() => {
    if (trail.has(node.id) || (defaultOpenRoots && isAnchorBranch)) {
      setExpanded(true);
    }
  }, [activeHref, trail, node.id, defaultOpenRoots, isAnchorBranch]);

  const effectiveExpanded = forceExpand || expanded;

  return (
    <>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-expanded={effectiveExpanded}
          aria-label={`${effectiveExpanded ? 'Свернуть' : 'Развернуть'}: ${node.label}`}
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex h-8 w-6 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-hover hover:text-ink active:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ChevronRight
            size={14}
            aria-hidden="true"
            className={`transition-transform ${effectiveExpanded ? 'rotate-90' : ''}`}
          />
        </button>
        {labelNode}
      </div>
      {effectiveExpanded && (
        <TreeNodes
          nodes={node.children ?? []}
          trail={trail}
          activeHref={activeHref}
          activeAnchor={activeAnchor}
          partPrefix={partPrefix}
          depth={depth + 1}
          defaultOpenRoots={defaultOpenRoots}
          forceExpand={forceExpand}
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
  forceExpand = false,
}: {
  readonly nodes: readonly NavNode[];
  readonly trail: ReadonlySet<string>;
  readonly activeHref?: string | undefined;
  readonly activeAnchor?: string | undefined;
  readonly partPrefix: string;
  readonly depth: number;
  readonly defaultOpenRoots?: boolean | undefined;
  readonly forceExpand?: boolean | undefined;
}) {
  const normalizedActive = normalizeMenuPath(activeHref);
  const isFlatLeafList =
    depth > 0 && !forceExpand && nodes.every((n) => !n.children || n.children.length === 0);
  const activeIdx = useMemo(
    () =>
      isFlatLeafList
        ? nodes.findIndex((n) => {
            if (n.href?.startsWith('#')) return activeAnchor === n.href;
            const nh = normalizeMenuPath(n.href);
            return Boolean(nh && normalizedActive === nh);
          })
        : -1,
    [isFlatLeafList, nodes, normalizedActive, activeAnchor],
  );
  const minVisible = activeIdx >= TREE_FLAT_PAGE_SIZE ? activeIdx + 1 : TREE_FLAT_PAGE_SIZE;
  const [visibleLimit, setVisibleLimit] = useState(minVisible);
  const effectiveLimit = Math.max(visibleLimit, minVisible);
  const renderedNodes =
    isFlatLeafList && nodes.length > effectiveLimit ? nodes.slice(0, effectiveLimit) : nodes;
  const remainingCount = nodes.length - renderedNodes.length;

  return (
    <ul
      className={
        depth > 0 ? 'ml-[11.5px] mt-1 space-y-0.5 border-l border-border pl-2.5' : 'space-y-1'
      }
    >
      {renderedNodes.map((node, index) => {
        const isAnchor = Boolean(node.href?.startsWith('#'));
        const normalizedHref = isAnchor ? null : normalizeMenuPath(node.href);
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
                forceExpand={forceExpand}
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
      {remainingCount > 0 && (
        <li>
          <div className="flex items-center gap-1">
            <span className="w-6 shrink-0" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setVisibleLimit((prev) => prev + TREE_FLAT_PAGE_SIZE)}
              className="flex min-h-9 flex-1 items-center rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-accent-ink hover:bg-surface-hover active:bg-accent-soft transition-colors focus-visible:outline-2 focus-visible:outline-accent"
            >
              Показать ещё ({remainingCount})
            </button>
          </div>
        </li>
      )}
    </ul>
  );
}
