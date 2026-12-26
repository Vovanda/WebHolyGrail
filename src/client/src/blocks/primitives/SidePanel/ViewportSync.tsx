'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

import {
  notifyRouteChanged,
  notifyViewportSettled,
  syncInitialDockLayout,
  willDockLayoutChange,
} from './panel-dock';
import { useViewportSync, VIEWPORT_SETTLED_EVENT } from './useViewportSync';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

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
  useViewportSync({ shouldSnapSettle: willDockLayoutChange });
  const pathname = useSafePathname();
  const prevPathnameRef = useRef<string | null>(pathname);

  // [DOCK-I3] Инициализируем `body[data-panel-layout]` до первого paint, чтобы CSS знал режим с кадра 0.
  useIsomorphicLayoutEffect(() => {
    syncInitialDockLayout();
  }, []);

  // [DOCK-T5] Единственный слушатель `viewport:settled` — передаёт событие в автомат дока.
  useEffect(() => {
    const onSettled = () => {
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
