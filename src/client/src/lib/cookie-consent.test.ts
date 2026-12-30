import { describe, expect, it } from 'vitest';
import type { SiteSettings } from 'contracts';
import { COOKIE_BANNER_KEY } from 'contracts';

import {
  buildConsentState,
  describeCookieBanner,
  hasConsentFor,
  parseCookieConsent,
  resolveActiveCounters,
  shouldShowCookieBanner,
  type ResolvedAnalyticsCounter,
} from './cookie-consent';

describe('cookie-consent', () => {
  it.each([
    { name: 'пустой JSON -> null', raw: '', expected: null },
    { name: 'битый JSON -> null', raw: '{bad', expected: null },
    { name: 'нет boolean полей -> null', raw: '{"analytics":"yes"}', expected: null },
    {
      name: 'валидный JSON -> state',
      raw: JSON.stringify({
        necessary: true,
        analytics: true,
        marketing: false,
        updatedAt: '2026-12-22',
      }),
      expected: { necessary: true, analytics: true, marketing: false, updatedAt: '2026-12-22' },
    },
  ])('$name', ({ raw, expected }) => {
    expect(parseCookieConsent(raw)).toEqual(expected);
  });

  it('hasConsentFor: necessary всегда true, analytics/marketing только при явном согласии', () => {
    expect(hasConsentFor('necessary', null)).toBe(true);
    expect(hasConsentFor('analytics', null)).toBe(false);
    expect(hasConsentFor('marketing', null)).toBe(false);

    const onlyAnalytics = buildConsentState(true, false);
    expect(hasConsentFor('analytics', onlyAnalytics)).toBe(true);
    expect(hasConsentFor('marketing', onlyAnalytics)).toBe(false);
  });

  it('resolveActiveCounters: фильтрует небезопасные ID и дедуплицирует', () => {
    const out = resolveActiveCounters(
      [
        { provider: 'yandex_metrika', counterId: '12345678', category: 'analytics' },
        { provider: 'yandex_metrika', counterId: '12345678', category: 'analytics' },
        { provider: 'google_analytics', counterId: 'G-ABCD1234' },
        { provider: 'vk_pixel', counterId: 'VK-RTRG-123456-abc' },
        { provider: 'yandex_metrika', counterId: '1);alert(1)//', category: 'analytics' },
      ],
      '12345678',
    );

    expect(out).toEqual([
      { provider: 'yandex_metrika', counterId: '12345678', category: 'analytics' },
      { provider: 'google_analytics', counterId: 'G-ABCD1234', category: 'analytics' },
      { provider: 'vk_pixel', counterId: 'VK-RTRG-123456-abc', category: 'marketing' },
    ]);
  });

  it('shouldShowCookieBanner: true при флаге или активном счётчике', () => {
    const empty = { siteName: 'T', contacts: {}, mainNav: [] } as unknown as SiteSettings;
    expect(shouldShowCookieBanner(empty)).toBe(false);
    expect(shouldShowCookieBanner({ ...empty, toggles: { [COOKIE_BANNER_KEY]: true } })).toBe(true);
    expect(shouldShowCookieBanner(empty, '12345678')).toBe(true);
  });

  it.each<{
    name: string;
    counters: readonly ResolvedAnalyticsCounter[] | undefined;
    hasAnalytics: boolean;
    hasMarketing: boolean;
    summaryContains: string;
    summaryNotContains?: string;
    analyticsProviders: readonly string[];
    marketingProviders: readonly string[];
  }>([
    {
      name: 'только Яндекс Метрика -> без рекламы и без Google Analytics',
      counters: [{ provider: 'yandex_metrika', counterId: '116356748', category: 'analytics' }],
      hasAnalytics: true,
      hasMarketing: false,
      summaryContains: 'для аналитики.',
      summaryNotContains: 'реклам',
      analyticsProviders: ['Яндекс Метрика'],
      marketingProviders: [],
    },
    {
      name: 'только VK Pixel -> только реклама без аналитики',
      counters: [{ provider: 'vk_pixel', counterId: 'VK-123', category: 'marketing' }],
      hasAnalytics: false,
      hasMarketing: true,
      summaryContains: 'для рекламы.',
      summaryNotContains: 'аналитик',
      analyticsProviders: [],
      marketingProviders: ['VK Pixel'],
    },
    {
      name: 'Метрика + GA4 + VK Pixel -> обе категории с точным списком провайдеров',
      counters: [
        { provider: 'yandex_metrika', counterId: '116356748', category: 'analytics' },
        { provider: 'google_analytics', counterId: 'G-TEST1234', category: 'analytics' },
        { provider: 'vk_pixel', counterId: 'VK-123', category: 'marketing' },
      ],
      hasAnalytics: true,
      hasMarketing: true,
      summaryContains: 'для аналитики и рекламы.',
      analyticsProviders: ['Яндекс Метрика', 'Google Analytics'],
      marketingProviders: ['VK Pixel'],
    },
    {
      name: 'только безкуковый Umami -> ни аналитических cookie, ни маркетинга',
      counters: [
        {
          provider: 'umami',
          counterId: 'u-123',
          category: 'analytics',
          scriptUrl: 'https://stats.sawking.tech/script.js',
        },
      ],
      hasAnalytics: false,
      hasMarketing: false,
      summaryContains: 'технические cookie',
      summaryNotContains: 'реклам',
      analyticsProviders: [],
      marketingProviders: [],
    },
    {
      name: 'пустой список [] -> только технические cookie',
      counters: [],
      hasAnalytics: false,
      hasMarketing: false,
      summaryContains: 'технические cookie',
      summaryNotContains: 'реклам',
      analyticsProviders: [],
      marketingProviders: [],
    },
    {
      name: 'counters не передан (undefined, R10 fallback) -> обе категории',
      counters: undefined,
      hasAnalytics: true,
      hasMarketing: true,
      summaryContains: 'для аналитики и рекламы.',
      analyticsProviders: ['Яндекс Метрика', 'Google Analytics'],
      marketingProviders: ['VK Pixel'],
    },
  ])(
    'describeCookieBanner: $name',
    ({
      counters,
      hasAnalytics,
      hasMarketing,
      summaryContains,
      summaryNotContains,
      analyticsProviders,
      marketingProviders,
    }) => {
      const vm = describeCookieBanner(counters);
      expect(vm.hasAnalytics).toBe(hasAnalytics);
      expect(vm.hasMarketing).toBe(hasMarketing);
      expect(vm.analyticsProviders).toEqual(analyticsProviders);
      expect(vm.marketingProviders).toEqual(marketingProviders);
      expect(vm.summaryText).toContain(summaryContains);
      if (summaryNotContains) {
        expect(vm.summaryText).not.toContain(summaryNotContains);
      }
    },
  );
});
