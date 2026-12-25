import { describe, expect, it } from 'vitest';

import { panelHasRouteFilter, panelMatchesRoute } from './panel-routes';

/**
 * Ошибка здесь либо уносит панель со страницы, где её ждут, либо вешает её
 * на весь сайт - и то и другое видно сразу и всем.
 */

describe('панель без масок', () => {
  it('показывается везде', () => {
    expect(panelMatchesRoute(undefined, '/blog')).toBe(true);
    expect(panelMatchesRoute([], '/blog')).toBe(true);
  });
});

describe('точный адрес', () => {
  it('совпадает сам с собой', () => {
    expect(panelMatchesRoute(['/video'], '/video')).toBe(true);
  });

  it('не цепляет соседей', () => {
    expect(panelMatchesRoute(['/video'], '/video-kurs')).toBe(false);
    expect(panelMatchesRoute(['/video'], '/blog')).toBe(false);
  });

  it('хвостовая косая черта ничего не меняет', () => {
    expect(panelMatchesRoute(['/video'], '/video/')).toBe(true);
    expect(panelMatchesRoute(['/video/'], '/video')).toBe(true);
  });
});

describe('звёздочка на конце', () => {
  it('берёт и сам адрес, и всё, что дальше', () => {
    expect(panelMatchesRoute(['/@whg/p/*'], '/@whg/p')).toBe(true);
    expect(panelMatchesRoute(['/@whg/p/*'], '/@whg/p/ZGVTAYZ')).toBe(true);
  });

  it('не выходит за свою ветку', () => {
    expect(panelMatchesRoute(['/@whg/p/*'], '/@whg/v/RsrNVjJ')).toBe(false);
    expect(panelMatchesRoute(['/video/*'], '/videoteka')).toBe(false);
  });
});

describe('звёздочка в середине', () => {
  it('берёт любой канал', () => {
    expect(panelMatchesRoute(['/@*/p/*'], '/@whg/p/ZGVTAYZ')).toBe(true);
    expect(panelMatchesRoute(['/@*/p/*'], '/@другой/p/ABC')).toBe(true);
  });

  it('различает соседние ветки', () => {
    expect(panelMatchesRoute(['/@*/p/*'], '/@whg/v/RsrNVjJ')).toBe(false);
  });

  it('заменяет ровно один кусочек', () => {
    expect(panelMatchesRoute(['/@*/p'], '/@whg/p')).toBe(true);
    expect(panelMatchesRoute(['/@*/p'], '/@whg/x/p')).toBe(false);
  });
});

describe('несколько масок', () => {
  it('хватает одного совпадения', () => {
    expect(panelMatchesRoute(['/video', '/@*/p/*'], '/video')).toBe(true);
  });
});

describe('адрес неизвестен', () => {
  it('панель показывается: пропавшая заметнее лишней', () => {
    expect(panelMatchesRoute(['/video'], null)).toBe(true);
    expect(panelMatchesRoute(undefined, null, ['/shop/*'])).toBe(true);
  });
});

describe('excludeRoutes (исключения с приоритетом над routes)', () => {
  it.each([
    {
      name: 'везде кроме /shop/*',
      routes: undefined,
      exclude: ['/shop/*'],
      path: '/shop/cart',
      expected: false,
    },
    {
      name: 'везде кроме /shop/* — совпадает сам /shop',
      routes: undefined,
      exclude: ['/shop/*'],
      path: '/shop',
      expected: false,
    },
    {
      name: 'везде кроме /shop/* — на /blog показывается',
      routes: undefined,
      exclude: ['/shop/*'],
      path: '/blog',
      expected: true,
    },
    {
      name: 'routes + excludeRoutes: /blog/promo скрыт, /blog/post показан',
      routes: ['/blog/*'],
      exclude: ['/blog/promo'],
      path: '/blog/promo',
      expected: false,
    },
    {
      name: 'routes + excludeRoutes: разрешённый подмаршрут',
      routes: ['/blog/*'],
      exclude: ['/blog/promo'],
      path: '/blog/post',
      expected: true,
    },
    {
      name: 'routes + excludeRoutes: чужой маршрут вне routes скрыт',
      routes: ['/blog/*'],
      exclude: ['/blog/promo'],
      path: '/faq',
      expected: false,
    },
    {
      name: 'исключение главной страницы /',
      routes: undefined,
      exclude: ['/'],
      path: '/',
      expected: false,
    },
    {
      name: 'исключение главной не скрывает вложенные',
      routes: undefined,
      exclude: ['/'],
      path: '/blog',
      expected: true,
    },
  ])('$name', ({ routes, exclude, path, expected }) => {
    expect(panelMatchesRoute(routes, path, exclude)).toBe(expected);
  });

  it('panelHasRouteFilter определяет наличие хотя бы одного фильтра', () => {
    expect(panelHasRouteFilter({})).toBe(false);
    expect(panelHasRouteFilter({ routes: [], excludeRoutes: [] })).toBe(false);
    expect(panelHasRouteFilter({ routes: ['/video'] })).toBe(true);
    expect(panelHasRouteFilter({ excludeRoutes: ['/shop/*'] })).toBe(true);
  });
});
