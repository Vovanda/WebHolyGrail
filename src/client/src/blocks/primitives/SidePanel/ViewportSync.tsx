'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

import { notifyRouteChanged, notifyViewportSettled } from './panel-dock';
import { syncPanelLayout } from './panel-layout';
import { useViewportSync, VIEWPORT_SETTLED_EVENT } from './useViewportSync';

function useSafePathname(): string | null {
  try {
    return usePathname();
  } catch {
    // SSR / юнит-тесты без AppRouterContext.
    return null;
  }
}

/**
 * Единственная на лист синхронизация окна и маршрута: `--vw`, заморозка на время
 * растягивания, пересчёт раскладки панелей и уведомление автомата дока при переходе по `<Link>`.
 *
 * @remarks
 * Живёт в `SiteLayout`, а не в каждой панели: на странице может быть несколько панелей
 * или ни одной, а `--vw` нужен центру, шапке и бургеру всегда. Один слушатель - одно
 * решение о раскладке и одна уступка (`side-panel:yield`) на каждое отпускание окна.
 */
export function ViewportSync(): null {
  useViewportSync();
  const pathname = useSafePathname();
  const prevPathnameRef = useRef<string | null>(pathname);

  useEffect(() => {
    const onSettled = () => {
      syncPanelLayout();
      notifyViewportSettled();
    };
    window.addEventListener(VIEWPORT_SETTLED_EVENT, onSettled);
    return () => window.removeEventListener(VIEWPORT_SETTLED_EVENT, onSettled);
  }, []);

  useEffect(() => {
    if (pathname === null || pathname === prevPathnameRef.current) return;
    prevPathnameRef.current = pathname;
    notifyRouteChanged(pathname);
  }, [pathname]);

  return null;
}
