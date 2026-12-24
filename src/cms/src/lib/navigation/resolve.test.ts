import type { Payload } from 'payload';
import { describe, expect, it } from 'vitest';

import type { MenuDoc } from 'contracts';

import { resolveMenuItems, resolveSiteNavigation, resolveSiteSitemap } from './resolve';
import type { SiteNavigationProvider } from './types';

function makePayloadStub({
  settings,
  menus = {},
  pages = [],
}: {
  settings: Record<string, unknown>;
  menus?: Record<string, MenuDoc>;
  pages?: Record<string, unknown>[];
}): Payload {
  return {
    config: { collections: [{ slug: 'pages' }, { slug: 'catalog-sections' }, { slug: 'users' }] },
    findGlobal: async () => settings,
    findByID: async ({ collection, id }: { collection: string; id: string | number }) => {
      if (collection === 'menus') {
        const found = menus[String(id)];
        if (found) return found;
      }
      throw new Error('not found');
    },
    find: async ({
      collection,
      where,
    }: {
      collection: string;
      where?: { and?: Array<{ slug?: { equals?: string } }> };
    }) => {
      if (collection === 'pages') {
        const slugFilter = where?.and?.find((c) => c.slug?.equals)?.slug?.equals;
        const docs = slugFilter ? pages.filter((p) => p['slug'] === slugFilter) : pages;
        return { docs };
      }
      return { docs: [] };
    },
  } as unknown as Payload;
}

const shopProvider: SiteNavigationProvider = {
  key: 'shop:sections',
  scope: 'site',
  module: 'shop',
  resolve: async () => [
    { id: 's1', label: 'Инструмент', href: '/shop/tools', sitemap: { priority: 0.8 } },
    { id: 's2', label: 'Краски', href: '/shop/paint', sitemap: { priority: 0.8 } },
  ],
};

const pagesProvider: SiteNavigationProvider = {
  key: 'pages:all',
  scope: 'site',
  resolve: async () => [
    { id: 'p1', label: 'Главная', href: '/', sitemap: { priority: 1 } },
    { id: 'p2', label: 'Скрытая', href: '/hidden', sitemap: { include: false } },
  ],
};

describe('resolveMenuItems', () => {
  it('смешивает link и dynamic (children/inline), фильтрует XSS и выключенные модули', async () => {
    const payload = makePayloadStub({ settings: {} });
    const menu: MenuDoc = {
      id: 'm1',
      slug: 'main',
      title: 'Главное',
      items: [
        { kind: 'link', label: 'О нас', href: '/about' },
        { kind: 'link', label: 'XSS', href: 'javascript:alert(1)' },
        {
          kind: 'dynamic',
          label: 'Каталог',
          href: '/shop',
          sourceKey: 'shop:sections',
          mode: 'children',
        },
        {
          kind: 'dynamic',
          sourceKey: 'shop:sections',
          mode: 'inline',
        },
      ],
    };

    const withShop = await resolveMenuItems(menu, { payload, toggles: {} }, [shopProvider]);
    expect(withShop.map((n) => n.label)).toEqual(['О нас', 'Каталог', 'Инструмент', 'Краски']);
    expect(withShop[1]?.children?.map((c) => c.href)).toEqual(['/shop/tools', '/shop/paint']);

    const withoutShop = await resolveMenuItems(
      menu,
      { payload, toggles: { 'module.shop': false } },
      [shopProvider],
    );
    expect(withoutShop.map((n) => n.label)).toEqual(['О нас']);
  });
});

describe('resolveSiteNavigation', () => {
  it('без назначенных меню работает R10-фолбэк на mainNav / footerNav', async () => {
    const payload = makePayloadStub({
      settings: {
        mainNav: [{ label: 'Видео', href: '/video' }],
        footerNav: [{ label: 'Контакты', href: '/contacts' }],
      },
    });
    const nav = await resolveSiteNavigation({
      payload,
      pathname: '/',
      toggles: { 'module.shop': false },
      providers: [shopProvider],
    });
    expect(nav.header).toEqual({
      visible: true,
      items: [{ id: 'legacy-0-/video', label: 'Видео', href: '/video' }],
    });
    expect(nav.footer).toEqual({
      visible: true,
      items: [{ id: 'legacy-0-/contacts', label: 'Контакты', href: '/contacts' }],
    });
  });

  it('поддерживает override страницы: hide, custom и inherit', async () => {
    const globalMenu: MenuDoc = {
      id: 'g1',
      slug: 'global',
      title: 'Глобальное',
      items: [{ kind: 'link', label: 'Глобально', href: '/global' }],
    };
    const landingMenu: MenuDoc = {
      id: 'l1',
      slug: 'landing',
      title: 'Лендинг',
      items: [{ kind: 'link', label: 'Тарифы', href: '/#prices' }],
    };
    const payload = makePayloadStub({
      settings: {
        mainNav: [{ label: 'Legacy', href: '/legacy' }],
        navigationSlots: { headerMenu: globalMenu, drawerMenu: globalMenu, footerMenu: globalMenu },
      },
      menus: { g1: globalMenu, l1: landingMenu },
      pages: [
        {
          slug: 'promo',
          navigation: {
            headerMode: 'hide',
            drawerMode: 'custom',
            drawerMenu: 'l1',
            footerMode: 'inherit',
          },
        },
      ],
    });

    const nav = await resolveSiteNavigation({
      payload,
      pathname: '/promo',
      toggles: {},
      providers: [],
    });
    expect(nav.header).toEqual({ visible: false, items: [] });
    expect(nav.drawer.items.map((i) => i.href)).toEqual(['/#prices']);
    expect(nav.footer.items.map((i) => i.href)).toEqual(['/global']);
  });
});

describe('resolveSiteSitemap', () => {
  it('исключает noindex, #якоря и выключенные модули, дедуплицирует URL', async () => {
    const payload = makePayloadStub({
      settings: {
        mainNav: [
          { label: 'Главная', href: '/' },
          { label: 'Якорь', href: '/#features' },
          { label: 'О нас', href: '/about' },
        ],
      },
    });

    const off = await resolveSiteSitemap({
      payload,
      baseUrl: 'https://example.com',
      toggles: { 'module.shop': false },
      providers: [pagesProvider, shopProvider],
    });
    expect(off.map((e) => e.url)).toEqual(['https://example.com/', 'https://example.com/about']);

    const on = await resolveSiteSitemap({
      payload,
      baseUrl: 'https://example.com',
      toggles: {},
      providers: [pagesProvider, shopProvider],
    });
    expect(on.map((e) => e.url)).toEqual([
      'https://example.com/',
      'https://example.com/shop/tools',
      'https://example.com/shop/paint',
      'https://example.com/about',
    ]);
  });

  it('не пропускает noindex-страницу из pages:all даже при ручной ссылке в Menus/mainNav', async () => {
    const menu: MenuDoc = {
      id: 'm1',
      slug: 'shared',
      title: 'Общее',
      items: [
        { kind: 'link', label: 'Скрытая', href: '/hidden' },
        { kind: 'link', label: 'О нас', href: '/about' },
      ],
    };
    const payload = makePayloadStub({
      settings: {
        navigationSlots: { headerMenu: menu, drawerMenu: menu, footerMenu: menu },
      },
    });
    const entries = await resolveSiteSitemap({
      payload,
      baseUrl: 'https://example.com',
      toggles: {},
      providers: [pagesProvider],
    });
    expect(entries.map((e) => e.url)).toEqual([
      'https://example.com/',
      'https://example.com/about',
    ]);
  });

  it('дедуплицирует одинаковое меню в header/drawer/footer и вызывает провайдер один раз', async () => {
    let calls = 0;
    const countingProvider: SiteNavigationProvider = {
      key: 'shop:sections',
      scope: 'context',
      resolve: async () => {
        calls += 1;
        return [{ id: 's1', label: 'Инструмент', href: '/shop/tools' }];
      },
    };
    const sharedMenu: MenuDoc = {
      id: 'shared-1',
      slug: 'shared',
      title: 'Общее',
      items: [{ kind: 'dynamic', sourceKey: 'shop:sections', mode: 'inline' }],
    };
    const payload = makePayloadStub({
      settings: {
        navigationSlots: {
          headerMenu: sharedMenu,
          drawerMenu: 'shared-1',
          footerMenu: sharedMenu,
        },
      },
      menus: { 'shared-1': sharedMenu },
    });

    const entries = await resolveSiteSitemap({
      payload,
      baseUrl: 'https://example.com',
      toggles: {},
      providers: [countingProvider],
    });
    expect(calls).toBe(1);
    expect(entries.map((e) => e.url)).toEqual(['https://example.com/shop/tools']);
  });
});
