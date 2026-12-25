import type { Payload } from 'payload';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { forgetToggles } from '../toggles/source';
import { adoptLegacyNavigation, mapLegacyNavToMenuItems } from './adopt';

interface StubOptions {
  settings?: Record<string, unknown>;
  menus?: Array<Record<string, unknown>>;
  toggles?: Array<Record<string, unknown>>;
  throwOn?: 'findGlobal' | 'findMenus' | 'findToggles' | 'create' | 'updateGlobal';
}

function makePayloadStub(options: StubOptions = {}) {
  const createdMenus: Array<Record<string, unknown>> = [];
  const deletedMenuIds: Array<string | number> = [];
  const updatedGlobals: Array<Record<string, unknown>> = [];
  const menus = [...(options.menus ?? [])];

  const payload = {
    logger: { warn: vi.fn(), info: vi.fn() },
    findGlobal: vi.fn(async () => {
      if (options.throwOn === 'findGlobal') throw new Error('boom findGlobal');
      return options.settings ?? {};
    }),
    find: vi.fn(async ({ collection }: { collection: string }) => {
      if (collection === 'menus') {
        if (options.throwOn === 'findMenus') throw new Error('boom findMenus');
        return { docs: menus };
      }
      if (collection === 'feature-toggles') {
        if (options.throwOn === 'findToggles') throw new Error('boom findToggles');
        return { docs: options.toggles ?? [] };
      }
      return { docs: [] };
    }),
    create: vi.fn(
      async ({ collection, data }: { collection: string; data: Record<string, unknown> }) => {
        if (options.throwOn === 'create') throw new Error('boom create');
        const doc = { id: menus.length + createdMenus.length + 1, ...data };
        if (collection === 'menus') createdMenus.push(doc);
        return doc;
      },
    ),
    delete: vi.fn(async ({ collection, id }: { collection: string; id: string | number }) => {
      if (collection === 'menus') deletedMenuIds.push(id);
      return { id };
    }),
    updateGlobal: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      if (options.throwOn === 'updateGlobal') throw new Error('boom updateGlobal');
      updatedGlobals.push(data);
      return data;
    }),
  } as unknown as Payload;

  return { payload, createdMenus, deletedMenuIds, updatedGlobals };
}

describe('mapLegacyNavToMenuItems', () => {
  it('переносит внешние ссылки и children, отбрасывая пустые и небезопасные адреса', () => {
    const result = mapLegacyNavToMenuItems([
      {
        label: 'Документы',
        href: '/docs',
        external: false,
        children: [
          { label: 'Старт', href: '/docs/start' },
          { label: 'Внешняя', href: 'https://example.com', external: true },
          { label: 'XSS', href: 'javascript:alert(1)' },
          { label: '   ', href: '/empty-label' },
        ],
      },
      { label: 'Небезопасная', href: 'data:text/html,hi' },
      { label: 'Без ссылки', href: '' },
      { label: 'Внешняя ссылка', href: 'https://github.com/Vovanda/WebHolyGrail', external: true },
    ]);

    expect(result).toEqual([
      {
        kind: 'link',
        label: 'Документы',
        href: '/docs',
        external: false,
        children: [
          { label: 'Старт', href: '/docs/start', external: false },
          { label: 'Внешняя', href: 'https://example.com', external: true },
        ],
      },
      {
        kind: 'link',
        label: 'Внешняя ссылка',
        href: 'https://github.com/Vovanda/WebHolyGrail',
        external: true,
      },
    ]);
  });
});

describe('adoptLegacyNavigation', () => {
  beforeEach(() => {
    forgetToggles();
  });

  it.each([
    {
      name: 'mainNav без включённого shop создаёт 1 меню main и привязывает все 3 слота',
      settings: {
        mainNav: [
          { label: 'Главная', href: '/' },
          { label: 'FAQ', href: '/faq' },
        ],
      },
      toggles: [{ key: 'module.shop', production: false, staging: false, development: false }],
      expectedMenus: [{ slug: 'main', title: 'Основное меню', labels: ['Главная', 'FAQ'] }],
      expectedSlots: { headerMenu: 1, drawerMenu: 1, footerMenu: 1 },
    },
    {
      name: 'mainNav с включённым shop без /shop добавляет пункт каталога с menuTitle',
      settings: {
        mainNav: [{ label: 'О нас', href: '/about' }],
        shop: { menuTitle: 'Витрина' },
      },
      toggles: [{ key: 'module.shop', production: true, staging: true, development: true }],
      expectedMenus: [{ slug: 'main', title: 'Основное меню', labels: ['О нас', 'Витрина'] }],
      expectedSlots: { headerMenu: 1, drawerMenu: 1, footerMenu: 1 },
    },
    {
      name: 'mainNav с включённым shop и уже существующим /shop не дублирует пункт',
      settings: {
        mainNav: [
          { label: 'О нас', href: '/about' },
          { label: 'Каталог', href: '/shop/' },
        ],
        shop: { menuTitle: 'Магазин' },
      },
      toggles: [{ key: 'module.shop', production: true, staging: true, development: true }],
      expectedMenus: [{ slug: 'main', title: 'Основное меню', labels: ['О нас', 'Каталог'] }],
      expectedSlots: { headerMenu: 1, drawerMenu: 1, footerMenu: 1 },
    },
    {
      name: 'mainNav + отдельный footerNav создают 2 меню и разводят слоты',
      settings: {
        mainNav: [{ label: 'Видео', href: '/video' }],
        footerNav: [{ label: 'Контакты', href: '/contacts' }],
      },
      toggles: [{ key: 'module.shop', production: false, staging: false, development: false }],
      expectedMenus: [
        { slug: 'main', title: 'Основное меню', labels: ['Видео'] },
        { slug: 'footer', title: 'Меню подвала', labels: ['Контакты'] },
      ],
      expectedSlots: { headerMenu: 1, drawerMenu: 1, footerMenu: 2 },
    },
  ])('$name', async ({ settings, toggles, expectedMenus, expectedSlots }) => {
    const { payload, createdMenus, updatedGlobals } = makePayloadStub({ settings, toggles });

    const res = await adoptLegacyNavigation(payload);

    expect(res).toEqual({ migrated: true, menusCreated: expectedMenus.length });
    expect(
      createdMenus.map((m) => ({
        slug: m['slug'],
        title: m['title'],
        labels: (m['items'] as Array<{ label: string }>).map((item) => item.label),
      })),
    ).toEqual(expectedMenus);
    expect(updatedGlobals).toEqual([{ navigationSlots: expectedSlots }]);
    // Старые поля mainNav/footerNav не затираются (R10).
    expect(updatedGlobals[0]).not.toHaveProperty('mainNav');
    expect(updatedGlobals[0]).not.toHaveProperty('footerNav');
  });

  it.each([
    {
      name: 'уже назначен headerMenu',
      options: {
        settings: {
          mainNav: [{ label: 'О нас', href: '/about' }],
          navigationSlots: { headerMenu: 10 },
        },
      },
    },
    {
      name: 'уже назначен drawerMenu',
      options: {
        settings: {
          mainNav: [{ label: 'О нас', href: '/about' }],
          navigationSlots: { drawerMenu: 11 },
        },
      },
    },
    {
      name: 'уже назначен footerMenu',
      options: {
        settings: {
          mainNav: [{ label: 'О нас', href: '/about' }],
          navigationSlots: { footerMenu: 12 },
        },
      },
    },
    {
      name: 'в коллекции menus уже есть запись',
      options: {
        settings: { mainNav: [{ label: 'О нас', href: '/about' }] },
        menus: [{ id: 1, slug: 'custom' }],
      },
    },
    {
      name: 'mainNav и footerNav пустые',
      options: { settings: { mainNav: [], footerNav: [] } },
    },
    {
      name: 'все legacy-ссылки отфильтрованы как небезопасные',
      options: { settings: { mainNav: [{ label: 'XSS', href: 'javascript:alert(1)' }] } },
    },
  ])('идемпотентен и пропускает перенос: $name', async ({ options }) => {
    const { payload, createdMenus, updatedGlobals } = makePayloadStub(options);

    const res = await adoptLegacyNavigation(payload);

    expect(res).toEqual({ migrated: false, menusCreated: 0 });
    expect(createdMenus).toHaveLength(0);
    expect(updatedGlobals).toHaveLength(0);
  });

  it.each(['findGlobal', 'findMenus', 'findToggles', 'create', 'updateGlobal'] as const)(
    'не бросает исключение при ошибке %s и откатывает созданные меню при сбое updateGlobal',
    async (throwOn) => {
      const { payload, createdMenus, deletedMenuIds } = makePayloadStub({
        settings: { mainNav: [{ label: 'О нас', href: '/about' }] },
        toggles: [{ key: 'module.shop', production: false, staging: false, development: false }],
        throwOn,
      });

      const res = await adoptLegacyNavigation(payload);
      expect(res).toEqual({ migrated: false, menusCreated: 0 });
      if (throwOn === 'updateGlobal') {
        expect(deletedMenuIds).toEqual(createdMenus.map((m) => m['id']));
      }
      if (throwOn === 'findToggles') {
        expect(createdMenus).toHaveLength(0);
      }
    },
  );

  it('при пустом mainNav и непустом footerNav не ставит меню подвала в шапку', async () => {
    const { payload, updatedGlobals } = makePayloadStub({
      settings: {
        mainNav: [],
        footerNav: [{ label: 'Контакты', href: '/contacts' }],
        navigationSlots: { contextPanel: { side: 'right' } },
      },
      toggles: [{ key: 'module.shop', production: false, staging: false, development: false }],
    });

    const res = await adoptLegacyNavigation(payload);
    expect(res).toEqual({ migrated: true, menusCreated: 1 });
    expect(updatedGlobals[0]).toEqual({
      navigationSlots: {
        contextPanel: { side: 'right' },
        headerMenu: null,
        drawerMenu: null,
        footerMenu: 1,
      },
    });
  });
});
