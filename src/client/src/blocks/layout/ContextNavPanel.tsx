'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { ResolvedContextPanel, ResolvedSiteNavigation } from 'contracts';

import { SideTreePanel } from '@/blocks/primitives/SideTreePanel';
import { useSideDockOpen } from '@/blocks/primitives/SidePanel/panel-dock';
import { isSpecializedSidebarPath, normalizeContextNavPath } from '@/lib/context-nav';

/**
 * Контекстная боковая панель навигации (оглавление статьи, серия блога, якоря секций).
 *
 * @remarks
 * Строится поверх общего `SideTreePanel` (push-`SidePanel` с `keepOpenOnDesktop`).
 * Следит за клиентской сменой маршрута через `usePathname()` и подтягивает актуальный
 * состав панели через same-origin `/internal/navigation/slots` (R15), потому что
 * корневой `RootLayout` в App Router не перерендеривается при переходах по `<Link>`.
 *
 * Кнопка открытия стоит в полосе шапки (`top: 0.625rem` из `.action-button--floating`),
 * симметрично бургеру `NavDrawer`: слева от логотипа для `side="left"` и левее бургера
 * для `side="right"`. Пока панель открыта (`isOpen`), кнопка скрывается — у панели
 * есть свой крестик закрытия.
 */
export function ContextNavPanel({
  panel: initialPanel,
  activeHref,
}: {
  readonly panel: ResolvedContextPanel | null;
  readonly activeHref?: string | undefined;
}) {
  const routerPathname = usePathname();
  const ssrPath = normalizeContextNavPath(activeHref);
  const currentPath = normalizeContextNavPath(routerPathname ?? activeHref);

  const [state, setState] = useState<{
    readonly path: string;
    readonly panel: ResolvedContextPanel | null;
  }>(() => ({ path: ssrPath, panel: initialPanel }));
  const [open, setOpen] = useState(false);

  // При переходе по <Link> синхронизируем панель с текущим маршрутом.
  useEffect(() => {
    if (currentPath === state.path) return;

    if (isSpecializedSidebarPath(currentPath)) {
      setOpen(false);
      setState({ path: currentPath, panel: null });
      return;
    }

    const controller = new AbortController();
    void fetch(`/internal/navigation/slots?path=${encodeURIComponent(currentPath)}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((res) => (res.ok ? (res.json() as Promise<ResolvedSiteNavigation>) : null))
      .then((nav) => {
        if (controller.signal.aborted) return;
        const next = nav?.contextPanel ?? null;
        if (!next?.visible || next.items.length === 0) {
          setOpen(false);
          setState({ path: currentPath, panel: null });
          return;
        }
        setState({ path: currentPath, panel: next });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setOpen(false);
        setState({ path: currentPath, panel: null });
      });

    return () => controller.abort();
  }, [currentPath, state.path]);

  // На специализированных маршрутах (/shop, /video, /channel) и при закрытой панели
  // на новом маршруте до ответа сервера не показываем устаревшую панель ни на один кадр.
  const panel =
    isSpecializedSidebarPath(currentPath) || (!open && state.path !== currentPath)
      ? null
      : state.panel;
  const dockOpenOnSide = useSideDockOpen(panel?.side ?? 'left');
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
      icon={<SidebarIcon side={panel.side} />}
      ariaLabel={panel.title || 'Навигация по странице'}
      partPrefix="context-nav"
      keepOpenOnDesktop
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
