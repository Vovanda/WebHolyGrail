import { describe, expect, it } from 'vitest';

import { resolveRuntimeSiteUrl } from './index';

describe('resolveRuntimeSiteUrl', () => {
  it.each([
    {
      name: 'берёт NEXT_PUBLIC_SITE_URL из рантайма без хвостового слэша',
      env: { NEXT_PUBLIC_SITE_URL: 'https://sawking.tech/' },
      fallback: 'http://localhost:3000',
      expected: 'https://sawking.tech',
    },
    {
      name: 'отбрасывает build-заглушку .invalid и использует SITE_URL',
      env: {
        NEXT_PUBLIC_SITE_URL: 'https://build.invalid',
        SITE_URL: 'https://zoo.sawking.tech/',
      },
      fallback: 'http://localhost:3000',
      expected: 'https://zoo.sawking.tech',
    },
    {
      name: 'при невалидном URL падает на fallback без хвостового слэша',
      env: { NEXT_PUBLIC_SITE_URL: 'not-a-url' },
      fallback: 'http://localhost:3000/',
      expected: 'http://localhost:3000',
    },
    {
      name: 'отбрасывает небезопасные схемы javascript:/file: и домен invalid.',
      env: { NEXT_PUBLIC_SITE_URL: 'javascript:alert(1)', SITE_URL: 'https://build.invalid.' },
      fallback: 'http://localhost:3000',
      expected: 'http://localhost:3000',
    },
    {
      name: 'при пустом env возвращает fallback',
      env: {},
      fallback: 'https://example.com',
      expected: 'https://example.com',
    },
  ])('$name', ({ env, fallback, expected }) => {
    expect(resolveRuntimeSiteUrl(fallback, env)).toBe(expected);
  });
});
