import { describe, expect, it } from 'vitest';

import { previewPath, siteUrl } from './preview';

describe('siteUrl (runtime-чтение адреса сайта)', () => {
  it.each([
    {
      name: 'берёт NEXT_PUBLIC_SITE_URL и убирает хвостовые слэши',
      env: { NEXT_PUBLIC_SITE_URL: 'https://zoo.sawking.tech///' },
      expected: 'https://zoo.sawking.tech',
    },
    {
      name: 'игнорирует build-заглушку .invalid и падает на SITE_URL',
      env: {
        NEXT_PUBLIC_SITE_URL: 'https://build.invalid',
        SITE_URL: 'https://sawking.tech/',
      },
      expected: 'https://sawking.tech',
    },
    {
      name: 'при единственной заглушке build.invalid возвращает localhost',
      env: { NEXT_PUBLIC_SITE_URL: 'https://build.invalid' },
      expected: 'http://localhost:3000',
    },
    {
      name: 'отбрасывает небезопасные протоколы и домен invalid с точкой',
      env: { NEXT_PUBLIC_SITE_URL: 'javascript:alert(1)', SITE_URL: 'https://invalid.' },
      expected: 'http://localhost:3000',
    },
    {
      name: 'при пустом окружении возвращает localhost',
      env: {},
      expected: 'http://localhost:3000',
    },
  ])('$name', ({ env, expected }) => {
    expect(siteUrl(env)).toBe(expected);
  });
});

describe('адрес предпросмотра', () => {
  it('у статьи ведёт в блог', () => {
    expect(previewPath('blog', 'first-note')).toMatch(/\/blog\/first-note$/);
  });

  it('у страницы ведёт в корень сайта', () => {
    expect(previewPath('', 'about')).toMatch(/\/about$/);
  });

  it('главная - это сам корень', () => {
    expect(previewPath('', '')).toMatch(/\/$/);
    expect(previewPath('', 'home')).toMatch(/\/$/);
  });

  it('лишние косые в адресе не создают пустых уровней', () => {
    expect(previewPath('blog', '/first-note/')).toMatch(/\/blog\/first-note$/);
  });

  it('без адреса записи предпросмотр не предлагается', () => {
    expect(previewPath('blog', null)).toBeNull();
    expect(previewPath('blog', '')).toBeNull();
  });
});
