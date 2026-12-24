import type { Payload } from 'payload';
import { describe, expect, it, vi } from 'vitest';

import type { MenuItemDoc } from 'contracts';

import { allNavigationProviders, isProviderEnabled, resolveCollectionSource } from './providers';
import type { NavigationContext } from './types';

function makeContext(opts: {
  findResult?: Record<string, unknown>[];
  registered?: string[];
  toggles?: Readonly<Record<string, boolean>>;
  item?: MenuItemDoc;
}) {
  const find = vi.fn(async () => ({ docs: opts.findResult ?? [] }));
  const payload = {
    config: {
      collections: (
        opts.registered ?? [
          'pages',
          'catalog-sections',
          'offers',
          'threads',
          'tags',
          'articles',
          'cities',
          'specialists',
          'users',
          'orders',
          'media',
          'playlists',
          'reusable-blocks',
          'menus',
          'payload-locked-documents',
        ]
      ).map((slug) => ({ slug })),
    },
    find,
  } as unknown as Payload;

  const ctx: NavigationContext = {
    payload,
    toggles: opts.toggles ?? {},
    ...(opts.item ? { item: opts.item } : {}),
  };
  return { ctx, find };
}

function getProvider(key: string) {
  const found = allNavigationProviders().find((p) => p.key === key);
  if (!found) throw new Error(`Provider not found: ${key}`);
  return found;
}

describe('resolveCollectionSource', () => {
  it.each([
    'users',
    'orders',
    'media',
    'playlists',
    'reusable-blocks',
    'menus',
    'payload-locked-documents',
    'payload-custom',
  ])('отклоняет закрытую или служебную коллекцию %s', async (slug) => {
    const { ctx, find } = makeContext({});
    const item: MenuItemDoc = {
      kind: 'dynamic',
      sourceKey: 'collection',
      collectionSlug: slug,
      labelField: 'title',
      hrefTemplate: '/x/{slug}',
    };
    expect(await resolveCollectionSource(ctx, item)).toEqual([]);
    expect(find).not.toHaveBeenCalled();
  });

  it('читает публичную коллекцию с overrideAccess: false и клампит limit в [1, 100]', async () => {
    const { ctx, find } = makeContext({
      findResult: [
        { id: 1, title: 'Раздел A', slug: 'a', updatedAt: '2026-12-01' },
        { id: 2, title: 'Небезопасно', slug: 'bad' },
      ],
    });
    const nodes = await resolveCollectionSource(ctx, {
      kind: 'dynamic',
      sourceKey: 'collection',
      collectionSlug: 'catalog-sections',
      labelField: 'title',
      hrefTemplate: '/shop/{slug}',
      limit: 999,
      sort: 'title',
    });

    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'catalog-sections',
        limit: 100,
        sort: 'title',
        depth: 0,
        overrideAccess: false,
      }),
    );
    expect(nodes).toEqual([
      {
        id: 'col:catalog-sections:1',
        label: 'Раздел A',
        href: '/shop/a',
        sitemap: { lastModified: '2026-12-01' },
      },
      {
        id: 'col:catalog-sections:2',
        label: 'Небезопасно',
        href: '/shop/bad',
      },
    ]);
  });

  it('клампит limit снизу до 1 и строит дерево по parentField', async () => {
    const { ctx, find } = makeContext({
      findResult: [
        { id: 1, title: 'Корень', slug: 'root', parent: null },
        { id: 2, title: 'Ребёнок', slug: 'child', parent: { id: 1 } },
      ],
    });
    const nodes = await resolveCollectionSource(ctx, {
      kind: 'dynamic',
      sourceKey: 'collection',
      collectionSlug: 'catalog-sections',
      labelField: 'title',
      hrefTemplate: '/shop/{slug}',
      parentField: 'parent',
      limit: 0,
    });

    expect(find).toHaveBeenCalledWith(expect.objectContaining({ limit: 1 }));
    expect(nodes).toEqual([
      {
        id: 'col:catalog-sections:1',
        label: 'Корень',
        href: '/shop/root',
        children: [{ id: 'col:catalog-sections:2', label: 'Ребёнок', href: '/shop/child' }],
      },
    ]);
  });

  it('отбрасывает записи при небезопасном hrefTemplate', async () => {
    const { ctx } = makeContext({
      findResult: [{ id: 1, title: 'XSS', slug: 'alert(1)' }],
    });
    const nodes = await resolveCollectionSource(ctx, {
      kind: 'dynamic',
      sourceKey: 'collection',
      collectionSlug: 'catalog-sections',
      labelField: 'title',
      hrefTemplate: 'javascript:{slug}',
    });
    expect(nodes).toEqual([]);
  });
});

describe('встроенные провайдеры навигации', () => {
  it('pages:all помечает noindex как include:false в режиме sitemap и пропускает при ctx.item', async () => {
    const provider = getProvider('pages:all');
    const docs = [
      { id: 1, slug: 'home', title: 'Главная' },
      { id: 2, slug: 'hidden', title: 'Скрытая', seo: { noindex: true } },
    ];

    const sitemapCtx = makeContext({ findResult: docs });
    const sitemapNodes = await provider.resolve(sitemapCtx.ctx);
    expect(sitemapNodes).toEqual([
      {
        id: 'page:1',
        label: 'Главная',
        href: '/',
        sitemap: { priority: 1, changeFrequency: 'weekly' },
      },
      {
        id: 'page:2',
        label: 'Скрытая',
        href: '/hidden',
        sitemap: { include: false },
      },
    ]);

    const menuCtx = makeContext({
      findResult: docs,
      item: { kind: 'dynamic', sourceKey: 'pages:prefix', mode: 'inline' },
    });
    const menuNodes = await provider.resolve(menuCtx.ctx);
    expect(menuNodes.map((n) => n.href)).toEqual(['/']);
  });

  it('shop:offers фильтрует hasPage:false и выключается флагом module.shop', async () => {
    const provider = getProvider('shop:offers');
    expect(isProviderEnabled(provider, { 'module.shop': false })).toBe(false);

    const { ctx, find } = makeContext({
      findResult: [
        { slug: 'with-page', title: 'Со страницей', hasPage: true },
        { slug: 'default-page', title: 'По умолчанию' },
        { slug: 'no-page', title: 'Без страницы', hasPage: false },
      ],
    });
    const nodes = await provider.resolve(ctx);
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'offers',
        where: { hasPage: { not_equals: false } },
      }),
    );
    expect(nodes.map((n) => n.href)).toEqual(['/shop/item/with-page', '/shop/item/default-page']);
  });

  it('blog:threads запрашивает status=published и отсекает черновики', async () => {
    const provider = getProvider('blog:threads');
    expect(isProviderEnabled(provider, { 'module.blog': false })).toBe(false);

    const { ctx, find } = makeContext({
      findResult: [
        { slug: 'pub', title: 'Опубликованный', status: 'published' },
        { slug: 'draft', title: 'Черновик', status: 'draft' },
      ],
    });
    const nodes = await provider.resolve(ctx);
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'threads',
        where: { status: { equals: 'published' } },
      }),
    );
    expect(nodes.map((n) => n.href)).toEqual(['/blog/thread/pub']);
  });

  it('blog:articles фильтрует по полю status=published (не _status) и отсекает черновики', async () => {
    const provider = getProvider('blog:articles');
    expect(isProviderEnabled(provider, { 'module.blog': false })).toBe(false);

    const { ctx, find } = makeContext({
      findResult: [
        { slug: 'pub', title: 'Статья', status: 'published', updatedAt: '2026-12-01' },
        { slug: 'draft', title: 'Черновик', status: 'draft', _status: 'published' },
      ],
    });
    const nodes = await provider.resolve(ctx);
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'articles',
        where: { status: { equals: 'published' } },
      }),
    );
    expect(nodes.map((n) => n.href)).toEqual(['/blog', '/blog/pub']);
  });

  it('specialists:cities и specialists:profiles привязаны к module=specialists и чтят noindex', async () => {
    const cities = getProvider('specialists:cities');
    const profiles = getProvider('specialists:profiles');
    expect(cities.module).toBe('specialists');
    expect(profiles.module).toBe('specialists');
    expect(isProviderEnabled(cities, { 'module.specialists': false })).toBe(false);
    expect(isProviderEnabled(profiles, { 'module.specialists': false })).toBe(false);

    const docs = [
      { slug: 'ivan', fullName: 'Иван' },
      { slug: 'hidden', fullName: 'Скрытый', seo: { noindex: true } },
    ];
    const sitemapCtx = makeContext({ findResult: docs });
    expect(await profiles.resolve(sitemapCtx.ctx)).toEqual([
      {
        id: 'specialist:ivan',
        label: 'Иван',
        href: '/specialists/ivan',
        sitemap: { priority: 0.6, changeFrequency: 'weekly' },
      },
      {
        id: 'specialist:hidden',
        label: 'Скрытый',
        href: '/specialists/hidden',
        sitemap: { include: false },
      },
    ]);

    const menuCtx = makeContext({
      findResult: docs,
      item: { kind: 'dynamic', sourceKey: 'specialists:cities', mode: 'inline' },
    });
    expect((await profiles.resolve(menuCtx.ctx)).map((n) => n.href)).toEqual(['/specialists/ivan']);
  });
});
