'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';

import { panelMatchesRoute } from './panel-routes';

function useSafePathname(): string | null {
  try {
    return usePathname();
  } catch {
    // SSR / юнит-тесты без AppRouterContext.
    return null;
  }
}

/**
 * Реактивный фильтр маршрутных панелей в `SiteLayout`.
 *
 * @remarks
 * В Next.js App Router корневой `RootLayout` не перерендеривается при клиентских
 * переходах по `<Link>`. Если панель имеет `routes` или `excludeRoutes`, эта
 * тонкая клиентская обёртка отслеживает `usePathname()` и включает/выключает
 * панель без полной перезагрузки, сохраняя точный SSR-результат через `initialPathname`.
 */
export function RoutePanelGate({
  routes,
  excludeRoutes,
  initialPathname,
  children,
}: {
  readonly routes?: ReadonlyArray<string> | undefined;
  readonly excludeRoutes?: ReadonlyArray<string> | undefined;
  readonly initialPathname?: string | null | undefined;
  readonly children: ReactNode;
}): ReactNode {
  const routerPathname = useSafePathname();
  const activePathname = routerPathname ?? initialPathname ?? null;
  if (!panelMatchesRoute(routes, activePathname, excludeRoutes)) {
    return null;
  }
  return children;
}
