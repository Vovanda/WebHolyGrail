'use client';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { resolveNavSlot, type NavItem, type ResolvedSiteNavigation } from 'contracts';

import { normalizeContextNavPath } from '@/lib/context-nav';

export interface SiteNavigationContextValue {
  /** Актуальная вычисленная навигация (header / drawer / footer / contextPanel). */
  readonly navigation: ResolvedSiteNavigation | null;
  /** Текущий нормализованный путь в браузере (или SSR-путь на первом рендере). */
  readonly currentPath: string;
  /** Путь, для которого получено текущее значение `navigation`. */
  readonly resolvedPath: string;
  /** Идёт загрузка слотов для нового маршрута. */
  readonly isPending: boolean;
}

const SiteNavigationContext = createContext<SiteNavigationContextValue | null>(null);

function useSafePathname(): string | null {
  try {
    return usePathname();
  } catch {
    // SSR / юнит-тесты без AppRouterContext.
    return null;
  }
}

/**
 * Чистое правило: нужно ли запрашивать `/internal/navigation/slots` для `currentPath`.
 * На SSR и первом кадре (когда `currentPath === resolvedPath`) запрос не делается.
 */
export function shouldFetchNavigationSlots(currentPath: string, resolvedPath: string): boolean {
  return currentPath !== resolvedPath;
}

/**
 * Единый провайдер слотов навигации для `Header`, `NavDrawer`, `Footer` и `ContextNavPanel`.
 *
 * @remarks
 * На SSR и первом кадре гидратации отдаёт `initialNavigation` (0 клиентских запросов).
 * При клиентском переходе по `<Link>` делает ровно один same-origin запрос
 * `/internal/navigation/slots?path=...` (R15) и синхронно обновляет все слоты.
 */
export function NavigationProvider({
  initialNavigation,
  initialPathname,
  children,
}: {
  readonly initialNavigation: ResolvedSiteNavigation | null;
  readonly initialPathname?: string | null | undefined;
  readonly children: ReactNode;
}) {
  const routerPathname = useSafePathname();
  const ssrPath = normalizeContextNavPath(initialPathname ?? undefined);
  const currentPath = normalizeContextNavPath(routerPathname ?? initialPathname ?? undefined);

  const [state, setState] = useState<{
    readonly path: string;
    readonly navigation: ResolvedSiteNavigation | null;
  }>(() => ({ path: ssrPath, navigation: initialNavigation }));

  useEffect(() => {
    if (!shouldFetchNavigationSlots(currentPath, state.path)) return;

    const controller = new AbortController();
    void fetch(`/internal/navigation/slots?path=${encodeURIComponent(currentPath)}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((res) => (res.ok ? (res.json() as Promise<ResolvedSiteNavigation>) : null))
      .then((nav) => {
        if (controller.signal.aborted) return;
        setState((prev) => ({
          path: currentPath,
          navigation: nav ?? prev.navigation,
        }));
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setState((prev) => ({ path: currentPath, navigation: prev.navigation }));
      });

    return () => controller.abort();
  }, [currentPath, state.path]);

  const value = useMemo<SiteNavigationContextValue>(
    () => ({
      navigation: state.navigation,
      currentPath,
      resolvedPath: state.path,
      isPending: currentPath !== state.path,
    }),
    [state.navigation, state.path, currentPath],
  );

  return <SiteNavigationContext.Provider value={value}>{children}</SiteNavigationContext.Provider>;
}

/**
 * Читает актуальную навигацию из `NavigationProvider` с безопасным fallback
 * для изолированных рендеров и unit-тестов вне провайдера.
 */
export function useSiteNavigation(
  fallbackNavigation?: ResolvedSiteNavigation | null,
  fallbackPathname?: string | null,
): SiteNavigationContextValue {
  const ctx = useContext(SiteNavigationContext);
  if (ctx) return ctx;
  const path = normalizeContextNavPath(fallbackPathname ?? undefined);
  return {
    navigation: fallbackNavigation ?? null,
    currentPath: path,
    resolvedPath: path,
    isPending: false,
  };
}

/**
 * Клиентский гейт видимости слота навигации (`header` / `footer`), позволяющий
 * держать сами `Header` и `Footer` серверными компонентами (R14).
 */
export function NavSlotVisibility({
  slot,
  fallbackNavigation,
  fallbackItems,
  children,
}: {
  readonly slot: 'header' | 'drawer' | 'footer';
  readonly fallbackNavigation?: ResolvedSiteNavigation | null | undefined;
  readonly fallbackItems: readonly NavItem[];
  readonly children: ReactNode;
}): ReactNode {
  const { navigation } = useSiteNavigation(fallbackNavigation);
  const resolved = resolveNavSlot(navigation ?? undefined, slot, fallbackItems);
  if (!resolved.visible) return null;
  return children;
}
