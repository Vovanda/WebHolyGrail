'use client';

import type { ResolvedContextPanel } from 'contracts';

import { SideTreePanel } from '@/blocks/primitives/SideTreePanel';

/**
 * Контекстная боковая панель навигации (оглавление статьи, серия блога, якоря секций).
 *
 * @remarks
 * Строится поверх общего `SideTreePanel` (push-`SidePanel` с `keepOpenOnDesktop`).
 * Справа смещается левее кнопки `NavDrawer`, чтобы две плавающие кнопки не перекрывались.
 */
export function ContextNavPanel({
  panel,
  activeHref,
}: {
  readonly panel: ResolvedContextPanel;
  readonly activeHref?: string | undefined;
}) {
  if (!panel.visible || panel.items.length === 0) return null;

  const isLeft = panel.side === 'left';
  const positionClass = isLeft
    ? 'left-[calc(var(--floating-inset-left,var(--side-gutter,0px))+24px)]'
    : 'left-[calc(var(--vw,100vw)-var(--floating-inset-right,var(--side-gutter,0px))-24px-var(--action-button-size,2.25rem)*2-12px)]';

  return (
    <SideTreePanel
      nodes={panel.items}
      activeHref={activeHref}
      side={panel.side}
      width="min(20rem, 88vw)"
      title={panel.title || 'Навигация'}
      ariaLabel={panel.title || 'Навигация по странице'}
      partPrefix="context-nav"
      keepOpenOnDesktop
      defaultOpenRoots
      trigger={({ open: show, isOpen }) => (
        <button
          type="button"
          onClick={show}
          data-part="context-nav-toggle"
          aria-expanded={isOpen}
          aria-label={panel.title || 'Навигация по странице'}
          className={`action-button action-button--floating yarl__no_scroll_padding z-50 top-[calc(var(--header-height,3.5rem)+0.75rem)] ${positionClass}`}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M4 6h16" />
            <path d="M4 12h10" />
            <path d="M4 18h13" />
          </svg>
        </button>
      )}
    />
  );
}
