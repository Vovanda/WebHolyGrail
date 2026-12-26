'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

import {
  configureClientTelemetry,
  installClientTelemetryObservers,
  trackClientEvent,
} from './client-telemetry';

/**
 * Глобальный клиентский агент телеметрии (монтируется один раз в `RootLayout`).
 *
 * @remarks
 * Нулевая работа при `enabled=false` (отключается флагом `telemetry.enabled`).
 * Измеряет `route_change_ms` при клиентских переходах и подключает слушатели
 * `window.onerror`, `unhandledrejection`, Core Web Vitals и CTA-кликов.
 */
export function TelemetryAgent({
  enabled,
  extended,
}: {
  readonly enabled: boolean;
  readonly extended: boolean;
}) {
  const pathname = usePathname();
  const prevPathRef = useRef<string | null>(null);
  const navStartRef = useRef<number>(0);

  useEffect(() => {
    configureClientTelemetry({ enabled, extended });
    if (!enabled) return undefined;
    return installClientTelemetryObservers();
  }, [enabled, extended]);

  useEffect(() => {
    if (!enabled) return;
    if (prevPathRef.current === null) {
      prevPathRef.current = pathname;
      navStartRef.current = performance.now();
      return;
    }
    if (prevPathRef.current !== pathname) {
      const from = prevPathRef.current;
      prevPathRef.current = pathname;
      const elapsed = Math.max(0, Math.round(performance.now() - navStartRef.current));
      navStartRef.current = performance.now();
      trackClientEvent('info', 'navigation', 'route_change', `Route changed to ${pathname}`, {
        route: pathname,
        durationMs: Math.min(elapsed, 60_000),
        meta: { from },
      });
    }
  }, [pathname, enabled]);

  return null;
}
