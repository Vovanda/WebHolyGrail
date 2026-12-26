'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ResolvedContextPanel } from 'contracts';

import { SideTreePanel } from '@/blocks/primitives/SideTreePanel';
import { useSideDockOpen } from '@/blocks/primitives/SidePanel/panel-dock';
import { isSpecializedSidebarPath } from '@/lib/context-nav';

import { useSiteNavigation } from './NavigationProvider';

/**
 * Контекстная боковая панель навигации (оглавление статьи, серия блога, якоря секций).
 *
 * @remarks
 * Строится поверх общего `SideTreePanel` (push-`SidePanel` с `keepOpenOnDesktop`).
 * Получает актуальный состав панели из единого `NavigationProvider` (1 общий запрос
 * `/internal/navigation/slots` на клиентский переход по `<Link>`, 0 запросов на SSR).
 *
 * Кнопка открытия стоит в полосе шапки (`top: 0.625rem` из `.action-button--floating`),
 * симметрично бургеру `NavDrawer`: слева от логотипа для `side="left"` и левее бургера
 * для `side="right"`. Пока открыта любая панель стороны (`isOpen || dockOpenOnSide`),
 * плавающая кнопка скрывается — у панели есть шапка с табами и крестиком.
 */
export function ContextNavPanel({
  panel: initialPanel,
  activeHref,
}: {
  readonly panel: ResolvedContextPanel | null;
  readonly activeHref?: string | undefined;
}) {
  const { navigation, currentPath, isPending } = useSiteNavigation(null, activeHref ?? null);
  const [open, setOpen] = useState(false);

  const livePanel = navigation ? (navigation.contextPanel ?? null) : initialPanel;
  const specialized = isSpecializedSidebarPath(currentPath);

  useEffect(() => {
    if (specialized || (!isPending && (!livePanel?.visible || livePanel.items.length === 0))) {
      setOpen(false);
    }
  }, [specialized, isPending, livePanel]);

  // На специализированных маршрутах (/shop, /video, /channel) и при закрытой панели
  // на новом маршруте до ответа провайдера не показываем устаревшую панель ни на один кадр.
  const panel = specialized || (!open && isPending) ? null : livePanel;
  const dockOpenOnSide = useSideDockOpen(panel?.side ?? 'left');
  const panelSide = panel?.side ?? 'left';
  const panelIcon = useMemo(() => <SidebarIcon side={panelSide} />, [panelSide]);
  if (!panel || !panel.visible || panel.items.length === 0) return null;

  const isLeft = panel.side === 'left';
  const positionClass = isLeft
    ? 'left-[calc(var(--floating-inset-left,var(--side-gutter,0px))+16px)] md:left-[calc(var(--floating-inset-left,var(--side-gutter,0px))+24px)]'
    : 'left-[calc(var(--vw,100vw)-var(--floating-inset-right,var(--side-gutter,0px))-16px-var(--action-button-size,2.25rem)*2-12px)] md:left-[calc(var(--vw,100vw)-var(--floating-inset-right,var(--side-gutter,0px))-24px-var(--action-button-size,2.25rem)*2-12px)]';

  return (
    <SideTreePanel
      nodes={panel.items}
      activeHref={currentPath}
      side={panel.side}
      width="min(22rem, 88vw)"
      title={panel.title || 'Навигация'}
      icon={panelIcon}
      ariaLabel={panel.title || 'Навигация по странице'}
      partPrefix="context-nav"
      keepOpenOnDesktop
      manageHistory={false}
      defaultOpenRoots
      open={open}
      onOpenChange={setOpen}
      trigger={({ open: show, isOpen }) =>
        isOpen || dockOpenOnSide ? null : (
          <button
            type="button"
            onClick={show}
            data-part="context-nav-toggle"
            data-side={panel.side}
            aria-expanded={false}
            aria-label={panel.title || 'Навигация по странице'}
            className={`action-button action-button--floating yarl__no_scroll_padding z-50 ${positionClass}`}
          >
            <SidebarIcon side={panel.side} />
          </button>
        )
      }
    />
  );
}

/** Иконка боковой панели: визуально отличается от правого бургера основного меню. */
function SidebarIcon({ side }: { readonly side: 'left' | 'right' }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <line x1={side === 'left' ? 9 : 15} y1="4" x2={side === 'left' ? 9 : 15} y2="20" />
    </svg>
  );
}
