'use client';

import {
  isValidRequestId,
  sanitizeLogRoute,
  type LogLevel,
  type TelemetryEventInput,
} from 'contracts';

/**
 * Тонкий браузерный адаптер телеметрии `client-ux` (~2 КБ, без кук и ПДн, ADR-009).
 *
 * @remarks
 * - Отправляет события батчами через `navigator.sendBeacon('/internal/telemetry')`
 *   (с fallback на `fetch(..., { keepalive: true })`), привязывая `correlation_id`
 *   из `body[data-request-id]` для сквозной трассировки с SSR.
 * - Маскирует bearer-пути (`/order/<secret>`, `/i/<token>`) до отправки.
 * - Полностью очищает `PerformanceObserver`, слушатели и таймеры при размонтировании
 *   (безопасно под `reactStrictMode: true`).
 */

const ENDPOINT = '/internal/telemetry';
const FLUSH_INTERVAL_MS = 4_000;
const MAX_QUEUE_SIZE = 30;

let enabled = true;
let extended = false;
let queue: TelemetryEventInput[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let observersInstalled = false;
let pendingNavStartMs: number | null = null;
const reportedScrollDepths = new Set<number>();

export function configureClientTelemetry(config: {
  readonly enabled: boolean;
  readonly extended: boolean;
}): void {
  enabled = config.enabled;
  extended = config.extended;
  if (!enabled) {
    queue = [];
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
  }
}

/** Сбрасывает накопленные отметки `scroll_depth` при SPA-переходе на новую страницу. */
export function resetScrollDepthTracking(): void {
  reportedScrollDepths.clear();
}

/** Возвращает и сбрасывает время старта SPA-перехода (от клика по внутренней ссылке). */
export function consumePendingNavDurationMs(): number | null {
  if (pendingNavStartMs === null || typeof performance === 'undefined') return null;
  const elapsed = Math.max(0, Math.round(performance.now() - pendingNavStartMs));
  pendingNavStartMs = null;
  return elapsed <= 15_000 ? elapsed : null;
}

export function viewportClass(): 'mobile' | 'tablet' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop';
  const w = window.innerWidth;
  if (w < 768) return 'mobile';
  if (w < 1024) return 'tablet';
  return 'desktop';
}

function pageCorrelationId(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const raw = document.body?.dataset?.['requestId'];
  return isValidRequestId(raw) ? raw : undefined;
}

export function flushClientTelemetry(): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (!enabled || queue.length === 0 || typeof window === 'undefined') return;

  const batch = queue;
  queue = [];
  const payload = JSON.stringify({ events: batch });

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      if (navigator.sendBeacon(ENDPOINT, blob)) return;
    }
    void fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: payload,
      keepalive: true,
      credentials: 'same-origin',
    }).catch(() => {});
  } catch {
    // Телеметрия никогда не должна ломать основной поток приложения.
  }
}

export function trackClientEvent(
  level: LogLevel,
  moduleName: string,
  event: string,
  message: string,
  fields?: {
    readonly component?: string | undefined;
    readonly route?: string | undefined;
    readonly status?: number | undefined;
    readonly durationMs?: number | undefined;
    readonly meta?: Readonly<Record<string, unknown>> | undefined;
  },
): void {
  if (!enabled || typeof window === 'undefined') return;
  const route = sanitizeLogRoute(fields?.route ?? window.location.pathname);
  queue.push({
    level,
    module: moduleName,
    component: fields?.component,
    event,
    message,
    route,
    status: fields?.status,
    durationMs: fields?.durationMs,
    correlation_id: pageCorrelationId(),
    meta: fields?.meta,
  });

  if (level === 'error' || queue.length >= MAX_QUEUE_SIZE) {
    flushClientTelemetry();
    return;
  }

  if (!flushTimer) {
    flushTimer = setTimeout(flushClientTelemetry, FLUSH_INTERVAL_MS);
  }
}

export function trackClientError(
  moduleName: string,
  event: string,
  err: unknown,
  fields?: {
    readonly component?: string | undefined;
    readonly meta?: Readonly<Record<string, unknown>> | undefined;
  },
): void {
  const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  const digest =
    err && typeof err === 'object' && typeof (err as { digest?: unknown }).digest === 'string'
      ? (err as { digest: string }).digest
      : undefined;
  trackClientEvent('error', moduleName, event, message, {
    component: fields?.component,
    meta: {
      ...(digest ? { digest } : {}),
      ...(fields?.meta ?? {}),
    },
  });
}

function observeCoreWebVitals(): () => void {
  if (typeof PerformanceObserver === 'undefined' || typeof performance === 'undefined') {
    return () => {};
  }
  const vp = viewportClass();
  // Фиксируем исходный маршрут, чтобы при SPA-переходе CWV не приписывались новой странице.
  const initialRoute = sanitizeLogRoute(window.location.pathname);
  const observers: PerformanceObserver[] = [];

  try {
    const nav = performance.getEntriesByType('navigation')[0] as
      | PerformanceNavigationTiming
      | undefined;
    if (nav && nav.responseStart > 0) {
      trackClientEvent('info', 'web-vitals', 'cwv_ttfb', 'TTFB measured', {
        route: initialRoute,
        durationMs: Math.round(nav.responseStart),
        meta: { metric: 'TTFB', viewport: vp },
      });
    }
  } catch {
    /* unsupported */
  }

  try {
    const fcpObs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === 'first-contentful-paint') {
          trackClientEvent('info', 'web-vitals', 'cwv_fcp', 'FCP measured', {
            route: initialRoute,
            durationMs: Math.round(entry.startTime),
            meta: { metric: 'FCP', viewport: vp },
          });
          fcpObs.disconnect();
        }
      }
    });
    fcpObs.observe({ type: 'paint', buffered: true });
    observers.push(fcpObs);
  } catch {
    /* unsupported */
  }

  let latestLcp = 0;
  try {
    const lcpObs = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last) latestLcp = Math.round(last.startTime);
    });
    lcpObs.observe({ type: 'largest-contentful-paint', buffered: true });
    observers.push(lcpObs);
  } catch {
    /* unsupported */
  }

  let clsTotal = 0;
  try {
    const clsObs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & { hadRecentInput?: boolean; value?: number };
        if (!shift.hadRecentInput && typeof shift.value === 'number') {
          clsTotal += shift.value;
        }
      }
    });
    clsObs.observe({ type: 'layout-shift', buffered: true });
    observers.push(clsObs);
  } catch {
    /* unsupported */
  }

  let maxInp = 0;
  try {
    const inpObs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const ev = entry as PerformanceEntry & { interactionId?: number };
        if (ev.interactionId && entry.duration > maxInp) {
          maxInp = Math.round(entry.duration);
        }
      }
    });
    inpObs.observe({ type: 'event', buffered: true } as PerformanceObserverInit);
    observers.push(inpObs);
  } catch {
    /* unsupported */
  }

  if (extended) {
    try {
      const ltObs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.duration > 50) {
            trackClientEvent('warn', 'web-vitals', 'longtask', 'Main thread long task', {
              durationMs: Math.round(entry.duration),
              meta: { viewport: vp },
            });
          }
        }
      });
      ltObs.observe({ type: 'longtask', buffered: false });
      observers.push(ltObs);
    } catch {
      /* unsupported */
    }
  }

  let vitalsFlushed = false;
  const reportOnHide = () => {
    if (vitalsFlushed) return;
    vitalsFlushed = true;
    if (latestLcp > 0) {
      trackClientEvent('info', 'web-vitals', 'cwv_lcp', 'LCP measured', {
        route: initialRoute,
        durationMs: latestLcp,
        meta: { metric: 'LCP', viewport: vp },
      });
    }
    if (clsTotal > 0) {
      trackClientEvent('info', 'web-vitals', 'cwv_cls', 'CLS measured', {
        route: initialRoute,
        meta: { metric: 'CLS', value: Math.round(clsTotal * 1000) / 1000, viewport: vp },
      });
    }
    if (maxInp > 0) {
      trackClientEvent('info', 'web-vitals', 'cwv_inp', 'INP measured', {
        route: initialRoute,
        durationMs: maxInp,
        meta: { metric: 'INP', viewport: vp },
      });
    }
    flushClientTelemetry();
  };

  const onVisibility = () => {
    if (document.visibilityState === 'hidden') reportOnHide();
  };

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', reportOnHide);

  return () => {
    for (const obs of observers) obs.disconnect();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', reportOnHide);
  };
}

/**
 * Устанавливает глобальные браузерные слушатели с полноценным cleanup:
 * `window.onerror`, `unhandledrejection`, Core Web Vitals, CTA/контакты и (при P2)
 * глубину скролла и rage clicks.
 */
export function installClientTelemetryObservers(): () => void {
  if (typeof window === 'undefined' || observersInstalled || !enabled) return () => {};
  observersInstalled = true;

  const onError = (event: ErrorEvent) => {
    const target = event.target as HTMLElement | null;
    if (target && target !== (window as unknown) && target.tagName) {
      const tag = target.tagName.toLowerCase();
      if (tag === 'link' || tag === 'script') {
        trackClientEvent('warn', 'resource', 'resource_load_error', `Failed to load ${tag}`, {
          meta: { tag },
        });
      }
      return;
    }
    trackClientError('window', 'window_onerror', event.error ?? event.message);
  };

  const onRejection = (event: PromiseRejectionEvent) => {
    trackClientError('window', 'unhandled_rejection', event.reason);
  };

  // WeakRef исключает удержание удалённого из DOM узла.
  let lastClickRef: WeakRef<Element> | null = null;
  let clickTimes: number[] = [];

  const onClick = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const anchor = target.closest('a[href]');
    if (anchor) {
      const href = anchor.getAttribute('href') ?? '';
      if (/^(tel:|mailto:|https?:\/\/(t\.me|wa\.me|vk\.com)\/)/i.test(href)) {
        const kind = href.startsWith('tel:')
          ? 'tel'
          : href.startsWith('mailto:')
            ? 'mailto'
            : 'messenger';
        trackClientEvent('info', 'funnel', 'contact_click', `Contact link clicked (${kind})`, {
          meta: { kind },
        });
      } else if (
        href.startsWith('/') &&
        !href.startsWith('//') &&
        typeof performance !== 'undefined'
      ) {
        // Фиксируем момент клика по внутренней ссылке для точного route_change_ms.
        pendingNavStartMs = performance.now();
      }
    }

    if (extended) {
      const partEl = target.closest('[data-part]');
      const now = Date.now();
      if (lastClickRef?.deref() === target) {
        clickTimes = clickTimes.filter((t) => now - t <= 1000);
        clickTimes.push(now);
        if (clickTimes.length === 3) {
          trackClientEvent('warn', 'ux', 'rage_click', 'Rage click detected', {
            component: partEl?.getAttribute('data-part') ?? target.tagName.toLowerCase(),
          });
        }
      } else {
        lastClickRef = new WeakRef(target);
        clickTimes = [now];
      }
    }
  };

  const onScroll = () => {
    if (!extended) return;
    const doc = document.documentElement;
    const total = Math.max(1, doc.scrollHeight - window.innerHeight);
    const pct = Math.min(100, Math.round((window.scrollY / total) * 100));
    for (const mark of [25, 50, 75, 100]) {
      if (pct >= mark && !reportedScrollDepths.has(mark)) {
        reportedScrollDepths.add(mark);
        trackClientEvent('info', 'engagement', 'scroll_depth', `Scroll depth ${mark}%`, {
          meta: { depth: mark },
        });
      }
    }
  };

  window.addEventListener('error', onError, true);
  window.addEventListener('unhandledrejection', onRejection);
  document.addEventListener('click', onClick, { passive: true });
  if (extended) {
    window.addEventListener('scroll', onScroll, { passive: true });
  }
  const cleanupVitals = observeCoreWebVitals();

  return () => {
    cleanupVitals();
    window.removeEventListener('error', onError, true);
    window.removeEventListener('unhandledrejection', onRejection);
    document.removeEventListener('click', onClick);
    window.removeEventListener('scroll', onScroll);
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    lastClickRef = null;
    clickTimes = [];
    observersInstalled = false;
  };
}
