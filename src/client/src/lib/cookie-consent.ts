import type { AnalyticsCounter, ConsentCategory, SiteSettings } from 'contracts';
import { COOKIE_BANNER_KEY } from 'contracts';

export const COOKIE_CONSENT_STORAGE_KEY = 'whg_cookie_consent_v1';
export const COOKIE_CONSENT_EVENT = 'whg:cookie-consent-change';

export interface CookieConsentState {
  readonly necessary: true;
  readonly analytics: boolean;
  readonly marketing: boolean;
  readonly updatedAt: string;
}

export function buildConsentState(analytics: boolean, marketing: boolean): CookieConsentState {
  return {
    necessary: true,
    analytics,
    marketing,
    updatedAt: new Date().toISOString(),
  };
}

export function parseCookieConsent(raw: string | null | undefined): CookieConsentState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CookieConsentState>;
    if (typeof parsed.analytics !== 'boolean' || typeof parsed.marketing !== 'boolean') {
      return null;
    }
    return {
      necessary: true,
      analytics: parsed.analytics,
      marketing: parsed.marketing,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return null;
  }
}

export function hasConsentFor(
  category: ConsentCategory,
  state: CookieConsentState | null,
): boolean {
  if (category === 'necessary') return true;
  if (!state) return false;
  return category === 'analytics' ? state.analytics : state.marketing;
}

export function readCookieConsent(): CookieConsentState | null {
  if (typeof window === 'undefined') return null;
  try {
    return parseCookieConsent(window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function writeCookieConsent(state: CookieConsentState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // localStorage может быть недоступен в приватном режиме - выбор работает на текущую вкладку.
  }
  window.dispatchEvent(new CustomEvent(COOKIE_CONSENT_EVENT, { detail: state }));
}

const SAFE_COUNTER_ID = /^[A-Za-z0-9_-]{3,64}$/;

/** Безкуковые провайдеры (Umami, Rybbit) не требуют cookie-баннера по 152-ФЗ (ADR-009). */
export function isCookielessProvider(provider: AnalyticsCounter['provider']): boolean {
  return provider === 'umami' || provider === 'rybbit';
}

function sanitizeScriptUrl(raw: string | null | undefined): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    return isHttps || isLocalHttp ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

export interface ResolvedAnalyticsCounter {
  readonly provider: AnalyticsCounter['provider'];
  readonly counterId: string;
  readonly category: 'analytics' | 'marketing';
  readonly scriptUrl?: string | undefined;
}

export function resolveActiveCounters(
  counters?: readonly AnalyticsCounter[] | null,
  envYmId?: string | null,
): readonly ResolvedAnalyticsCounter[] {
  const result: ResolvedAnalyticsCounter[] = [];
  const seen = new Set<string>();

  const push = (
    provider: AnalyticsCounter['provider'],
    rawId: string | null | undefined,
    category: 'analytics' | 'marketing',
    rawScriptUrl?: string | null,
  ) => {
    const id = rawId?.trim() ?? '';
    if (!id || !SAFE_COUNTER_ID.test(id)) return;
    const scriptUrl = sanitizeScriptUrl(rawScriptUrl);
    if (isCookielessProvider(provider) && !scriptUrl) return;
    const key = `${provider}:${id}`;
    if (seen.has(key)) return;
    seen.add(key);
    result.push({
      provider,
      counterId: id,
      category,
      ...(scriptUrl ? { scriptUrl } : {}),
    });
  };

  for (const item of counters ?? []) {
    const category = item.category ?? (item.provider === 'vk_pixel' ? 'marketing' : 'analytics');
    push(item.provider, item.counterId, category, item.scriptUrl);
  }

  if (envYmId) {
    push('yandex_metrika', envYmId, 'analytics');
  }

  return result;
}

export function shouldShowCookieBanner(settings: SiteSettings, envYmId?: string | null): boolean {
  if (settings.toggles?.[COOKIE_BANNER_KEY] === true) return true;
  return resolveActiveCounters(settings.analytics?.counters, envYmId).some(
    (c) => !isCookielessProvider(c.provider),
  );
}

const PROVIDER_LABELS: Partial<Record<AnalyticsCounter['provider'], string>> = {
  yandex_metrika: 'Яндекс Метрика',
  google_analytics: 'Google Analytics',
  vk_pixel: 'VK Pixel',
};

function formatProviderList(labels: readonly string[]): string {
  if (labels.length === 0) return '';
  if (labels.length === 1) return labels[0]!;
  return `${labels.slice(0, -1).join(', ')} и ${labels[labels.length - 1]}`;
}

export interface CookieBannerViewModel {
  readonly hasAnalytics: boolean;
  readonly hasMarketing: boolean;
  readonly analyticsProviders: readonly string[];
  readonly marketingProviders: readonly string[];
  readonly summaryText: string;
  readonly analyticsDescription: string;
  readonly marketingDescription: string;
}

/**
 * Формирует честный текст и набор категорий cookie-баннера строго по подключённым
 * провайдерам (без упоминания рекламы и чужих сервисов, которых нет на сайте).
 *
 * Если `counters === undefined`, сохраняет обратную совместимость (R10) для старых
 * вызовов `CookieConsentBanner` без пропа `counters`.
 */
export function describeCookieBanner(
  counters?: readonly ResolvedAnalyticsCounter[],
): CookieBannerViewModel {
  const analyticsSet = new Set<string>();
  const marketingSet = new Set<string>();

  if (counters === undefined) {
    analyticsSet.add('Яндекс Метрика');
    analyticsSet.add('Google Analytics');
    marketingSet.add('VK Pixel');
  } else {
    for (const item of counters) {
      if (isCookielessProvider(item.provider)) continue;
      const label = PROVIDER_LABELS[item.provider] ?? item.provider;
      if (item.category === 'marketing') {
        marketingSet.add(label);
      } else {
        analyticsSet.add(label);
      }
    }
  }

  const analyticsProviders = [...analyticsSet];
  const marketingProviders = [...marketingSet];
  const hasAnalytics = analyticsProviders.length > 0;
  const hasMarketing = marketingProviders.length > 0;

  let summaryText = 'Мы используем технические cookie для работы и безопасности сайта.';
  if (hasAnalytics && hasMarketing) {
    summaryText =
      'Мы используем cookie для работы сайта и, с вашего согласия, для аналитики и рекламы.';
  } else if (hasAnalytics) {
    summaryText = 'Мы используем cookie для работы сайта и, с вашего согласия, для аналитики.';
  } else if (hasMarketing) {
    summaryText = 'Мы используем cookie для работы сайта и, с вашего согласия, для рекламы.';
  }

  const analyticsDescription = hasAnalytics
    ? `${formatProviderList(analyticsProviders)} — для оценки посещаемости и улучшения сайта.`
    : '';
  const marketingDescription = hasMarketing
    ? `${formatProviderList(marketingProviders)} — для оценки эффективности рекламы.`
    : '';

  return {
    hasAnalytics,
    hasMarketing,
    analyticsProviders,
    marketingProviders,
    summaryText,
    analyticsDescription,
    marketingDescription,
  };
}
