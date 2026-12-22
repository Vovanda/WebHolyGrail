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

const SAFE_COUNTER_ID = /^[A-Za-z0-9_-]{3,40}$/;

export interface ResolvedAnalyticsCounter {
  readonly provider: AnalyticsCounter['provider'];
  readonly counterId: string;
  readonly category: 'analytics' | 'marketing';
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
  ) => {
    const id = rawId?.trim() ?? '';
    if (!id || !SAFE_COUNTER_ID.test(id)) return;
    const key = `${provider}:${id}`;
    if (seen.has(key)) return;
    seen.add(key);
    result.push({ provider, counterId: id, category });
  };

  for (const item of counters ?? []) {
    const category = item.category ?? (item.provider === 'vk_pixel' ? 'marketing' : 'analytics');
    push(item.provider, item.counterId, category);
  }

  if (envYmId) {
    push('yandex_metrika', envYmId, 'analytics');
  }

  return result;
}

export function shouldShowCookieBanner(settings: SiteSettings, envYmId?: string | null): boolean {
  if (settings.toggles?.[COOKIE_BANNER_KEY] === true) return true;
  return resolveActiveCounters(settings.analytics?.counters, envYmId).length > 0;
}
