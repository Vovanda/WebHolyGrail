'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { findActiveTrail, type NavNode } from 'contracts';

import { SidePanel } from './SidePanel';

function isDesktopViewport(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;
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
  ariaLabel,
  side = 'right',
  width = 'min(22rem, 88vw)',
  keepOpenOnDesktop = true,
  open,
  onOpenChange,
  trigger,
  partPrefix = 'tree',
  defaultOpenRoots = false,
}: {
  readonly nodes: readonly NavNode[];
  readonly activeHref?: string | undefined;
  readonly title: string;
  readonly ariaLabel: string;
  readonly side?: 'left' | 'right' | undefined;
  readonly width?: string | undefined;
  readonly keepOpenOnDesktop?: boolean | undefined;
  readonly open?: boolean | undefined;
  readonly onOpenChange?: ((next: boolean) => void) | undefined;
  readonly trigger: (api: { readonly open: () => void; readonly isOpen: boolean }) => ReactNode;
  readonly partPrefix?: string | undefined;
  readonly defaultOpenRoots?: boolean | undefined;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  if (nodes.length === 0) return null;
  const isControlled = open !== undefined;
  const currentOpen = isControlled ? open : ownOpen;
  const handleOpenChange = (next: boolean) => {
    if (!isControlled) setOwnOpen(next);
    onOpenChange?.(next);
  };
  const trail = findActiveTrail(nodes, activeHref);

  return (
    <SidePanel
      side={side}
      width={width}
      title={title}
      keepOpenOnDesktop={keepOpenOnDesktop}
      open={currentOpen}
      onOpenChange={handleOpenChange}
      trigger={trigger}
    >
      <nav
        data-part={`${partPrefix}-tree`}
        aria-label={ariaLabel}
        onClick={(e) => {
          if ((e.target as Element).closest('a[href]') && !isDesktopViewport()) {
            handleOpenChange(false);
          }
        }}
      >
        <TreeNodes
          nodes={nodes}
          trail={trail}
          activeHref={activeHref}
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
  partPrefix,
  depth,
  defaultOpenRoots,
}: {
  readonly node: NavNode;
  readonly labelNode: ReactNode;
  readonly trail: ReadonlySet<string>;
  readonly activeHref?: string | undefined;
  readonly partPrefix: string;
  readonly depth: number;
  readonly defaultOpenRoots: boolean;
}) {
  const [expanded, setExpanded] = useState((defaultOpenRoots && depth === 0) || trail.has(node.id));

  return (
    <>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={`${expanded ? 'Свернуть' : 'Развернуть'}: ${node.label}`}
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex h-8 w-6 shrink-0 items-center justify-center rounded text-muted transition-transform hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span
            aria-hidden="true"
            className={`inline-block transition-transform ${expanded ? 'rotate-90' : ''}`}
          >
            ›
          </span>
        </button>
        {labelNode}
      </div>
      {expanded && (
        <TreeNodes
          nodes={node.children ?? []}
          trail={trail}
          activeHref={activeHref}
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
  partPrefix,
  depth,
  defaultOpenRoots = false,
}: {
  readonly nodes: readonly NavNode[];
  readonly trail: ReadonlySet<string>;
  readonly activeHref?: string | undefined;
  readonly partPrefix: string;
  readonly depth: number;
  readonly defaultOpenRoots?: boolean | undefined;
}) {
  const normalizedActive = normalizeTreePath(activeHref);

  return (
    <ul className={depth > 0 ? 'ml-3 border-l border-border pl-2' : ''}>
      {nodes.map((node) => {
        const normalizedHref = normalizeTreePath(node.href);
        const isActive = Boolean(normalizedHref && normalizedActive === normalizedHref);
        const content = (
          <>
            <span>{node.label}</span>
            {node.badge !== undefined && (
              <span className="tabular-nums text-muted">{node.badge}</span>
            )}
          </>
        );
        const rowClass = `flex min-h-10 flex-1 items-center justify-between gap-3 rounded-md px-2 text-sm transition-colors hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent ${
          isActive ? 'font-semibold text-accent' : 'text-ink'
        }`;
        const isAnchor = Boolean(node.href?.startsWith('#'));
        const labelNode = node.href ? (
          isAnchor ? (
            <a
              href={node.href}
              data-part={`${partPrefix}-node`}
              aria-current={isActive ? 'page' : undefined}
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
          <span data-part={`${partPrefix}-node`} className={rowClass}>
            {content}
          </span>
        );

        const hasChildren = Boolean(node.children && node.children.length > 0);
        return (
          <li key={node.id}>
            {hasChildren ? (
              <TreeBranch
                node={node}
                labelNode={labelNode}
                trail={trail}
                activeHref={activeHref}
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
