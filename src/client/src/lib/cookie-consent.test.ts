import { describe, expect, it } from 'vitest';
import type { SiteSettings } from 'contracts';
import { COOKIE_BANNER_KEY } from 'contracts';

import {
  buildConsentState,
  hasConsentFor,
  parseCookieConsent,
  resolveActiveCounters,
  shouldShowCookieBanner,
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
});
