'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { sanitizeLogRoute } from 'contracts';

import {
  configureClientTelemetry,
  consumePendingNavDurationMs,
  installClientTelemetryObservers,
  resetScrollDepthTracking,
  trackClientEvent,
} from './client-telemetry';

/**
 * Глобальный клиентский агент телеметрии (монтируется один раз в `RootLayout`).
 *
 * @remarks
 * Нулевая работа при `enabled=false` (отключается флагом `telemetry.enabled`).
 * Измеряет `route_change` от клика по внутренней ссылке (не время чтения),
 * сбрасывает `scroll_depth` при смене страницы и маскирует bearer-пути.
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

  useEffect(() => {
    configureClientTelemetry({ enabled, extended });
    if (!enabled) return undefined;
    return installClientTelemetryObservers();
  }, [enabled, extended]);

  useEffect(() => {
    if (!enabled) return;
    if (prevPathRef.current === null) {
      prevPathRef.current = pathname;
      return;
    }
    if (prevPathRef.current !== pathname) {
      const from = sanitizeLogRoute(prevPathRef.current);
      const to = sanitizeLogRoute(pathname);
      prevPathRef.current = pathname;
      resetScrollDepthTracking();
      const durationMs = consumePendingNavDurationMs();
      trackClientEvent('info', 'navigation', 'route_change', 'Client route changed', {
        route: to,
        ...(durationMs !== null ? { durationMs } : {}),
        meta: { from },
      });
    }
  }, [pathname, enabled]);

  return null;
}
