import type { Payload } from 'payload';
import { describe, expect, it } from 'vitest';

import type { MenuDoc } from 'contracts';

import {
  articleHeadingsProvider,
  articleSlugFromPath,
  blogThreadItemsProvider,
  pageHeadingsProvider,
  threadSlugFromPath,
} from './context-providers';
import { resolveSiteNavigation, resolveSiteSitemap } from './resolve';

function lexicalWithHeadings(items: Array<{ tag: 'h2' | 'h3'; text: string }>) {
  return {
    root: {
      type: 'root',
      children: items.map((i) => ({
        type: 'heading',
        tag: i.tag,
        children: [{ type: 'text', text: i.text }],
      })),
    },
  };
}

function matchesClause(doc: Record<string, unknown>, clause: Record<string, unknown>): boolean {
  if ('and' in clause && Array.isArray(clause['and'])) {
    return (clause['and'] as Array<Record<string, unknown>>).every((c) => matchesClause(doc, c));
  }
  for (const [key, rawCond] of Object.entries(clause)) {
    const cond = rawCond as { equals?: unknown };
    if (!cond || !('equals' in cond)) continue;
    const rawVal = doc[key];
    const actual =
      rawVal && typeof rawVal === 'object' && 'id' in rawVal
        ? (rawVal as { id?: unknown }).id
        : rawVal;
    if (actual !== cond.equals) return false;
  }
  return true;
}

function makeStub({
  settings = {},
  pages = [],
  articles = [],
  threads = [],
  menus = {},
}: {
  settings?: Record<string, unknown>;
  pages?: Array<Record<string, unknown>>;
  articles?: Array<Record<string, unknown>>;
  threads?: Array<Record<string, unknown>>;
  menus?: Record<string, MenuDoc>;
}) {
  return {
    config: { collections: [{ slug: 'pages' }, { slug: 'articles' }, { slug: 'threads' }] },
    findGlobal: async () => settings,
    findByID: async ({ collection, id }: { collection: string; id: string | number }) => {
      if (collection === 'menus' && menus[String(id)]) return menus[String(id)];
      throw new Error('not found');
    },
    find: async ({
      collection,
      where,
    }: {
      collection: string;
      where?: Record<string, unknown>;
    }) => {
      const filterDocs = (docs: Array<Record<string, unknown>>) =>
        where ? docs.filter((d) => matchesClause(d, where)) : docs;

      if (collection === 'pages') return { docs: filterDocs(pages) };
      if (collection === 'articles') return { docs: filterDocs(articles) };
      if (collection === 'threads') return { docs: filterDocs(threads) };
      return { docs: [] };
    },
  } as unknown as Payload;
}

describe('разбор путей блога', () => {
  it.each([
    ['/blog/my-post', 'my-post'],
    ['/blog/my-post/?q=1#h', 'my-post'],
    ['/blog/thread/series-1', null],
    ['/blog/threads', null],
    ['/blog/tag/news', null],
    ['/blog/tags', null],
    ['/blog/author/ivan', null],
    ['/blog/authors', null],
    ['/blog/rss.xml', null],
    ['/blog', null],
    ['/shop/item', null],
  ])('articleSlugFromPath(%s) -> %s', (path, expected) => {
    expect(articleSlugFromPath(path)).toBe(expected);
  });

  it.each([
    ['/blog/thread/series-1', 'series-1'],
    ['/blog/thread/series-1/', 'series-1'],
    ['/blog/my-post', null],
    ['/blog/thread', null],
  ])('threadSlugFromPath(%s) -> %s', (path, expected) => {
    expect(threadSlugFromPath(path)).toBe(expected);
  });
});

describe('contextNavigationProviders', () => {
  it('articleHeadingsProvider возвращает h2/h3, blogThreadItemsProvider список статей, pageHeadingsProvider якоря', async () => {
    const thread = { id: 10, slug: 'launch', title: 'Запуск', status: 'published' };
    const payload = makeStub({
      pages: [
        {
          slug: 'home',
          _status: 'published',
          blocks: [
            { blockType: 'hero', blockName: 'features', heading: 'Возможности' },
            { blockType: 'prose', blockName: 'stack', title: 'Стек' },
          ],
        },
      ],
      threads: [thread],
      articles: [
        {
          slug: 'part-1',
          title: 'Часть 1',
          status: 'published',
          _status: 'draft',
          thread,
          body: lexicalWithHeadings([
            { tag: 'h2', text: 'Старт' },
            { tag: 'h3', text: 'Детали' },
          ]),
        },
        {
          slug: 'part-2',
          title: 'Часть 2',
          status: 'published',
          thread,
          body: lexicalWithHeadings([]),
        },
        {
          slug: 'draft-leak',
          title: 'Черновик',
          status: 'draft',
          _status: 'published',
          thread,
          body: lexicalWithHeadings([{ tag: 'h2', text: 'Секрет' }]),
        },
      ],
    });

    const headings = await articleHeadingsProvider.resolve({
      payload,
      toggles: {},
      pathname: '/blog/part-1',
    });
    expect(headings[0]?.label).toBe('Старт');
    expect(headings[0]?.children?.[0]?.href).toBe('#detali');

    // Черновик по status не утекает даже при _status: published.
    expect(
      await articleHeadingsProvider.resolve({ payload, toggles: {}, pathname: '/blog/draft-leak' }),
    ).toEqual([]);

    const threadItems = await blogThreadItemsProvider.resolve({
      payload,
      toggles: {},
      pathname: '/blog/thread/launch',
    });
    expect(threadItems.map((n) => n.href)).toEqual(['/blog/part-1', '/blog/part-2']);

    const pageAnchors = await pageHeadingsProvider.resolve({
      payload,
      toggles: {},
      pathname: '/',
    });
    expect(pageAnchors.map((n) => n.href)).toEqual(['#features', '#stack']);
  });
});

describe('resolveSiteNavigation.contextPanel', () => {
  const thread = { id: 10, slug: 'guide', title: 'Гайд', status: 'published' };
  const draftThread = { id: 11, slug: 'draft-guide', title: 'Черновик серии', status: 'draft' };
  const articleBoth = {
    slug: 'post-both',
    title: 'Пост с серией',
    status: 'published',
    thread,
    body: lexicalWithHeadings([
      { tag: 'h2', text: 'Первый шаг' },
      { tag: 'h2', text: 'Второй шаг' },
    ]),
  };
  const articleSibling = {
    slug: 'post-2',
    title: 'Второй пост',
    status: 'published',
    thread,
    body: lexicalWithHeadings([]),
  };
  const articleOneHeading = {
    slug: 'post-one',
    title: 'Короткий пост',
    status: 'published',
    body: lexicalWithHeadings([{ tag: 'h2', text: 'Единственный' }]),
  };

  it.each([
    {
      name: 'статья с серией и заголовками в режиме auto -> две группы',
      articlesMode: 'auto',
      pathname: '/blog/post-both',
      expectedVisible: true,
      expectedTitle: 'Навигация',
      expectedLabels: ['Содержание', 'Гайд'],
    },
    {
      name: 'статья в режиме headings -> только содержание',
      articlesMode: 'headings',
      pathname: '/blog/post-both',
      expectedVisible: true,
      expectedTitle: 'Содержание',
      expectedLabels: ['Первый шаг', 'Второй шаг'],
    },
    {
      name: 'статья в режиме thread -> только серия',
      articlesMode: 'thread',
      pathname: '/blog/post-both',
      expectedVisible: true,
      expectedTitle: 'Гайд',
      expectedLabels: ['Пост с серией', 'Второй пост'],
    },
    {
      name: 'статья в режиме off -> скрыта',
      articlesMode: 'off',
      pathname: '/blog/post-both',
      expectedVisible: false,
      expectedTitle: '',
      expectedLabels: [],
    },
    {
      name: 'статья с 1 заголовком без серии -> скрыта',
      articlesMode: 'auto',
      pathname: '/blog/post-one',
      expectedVisible: false,
      expectedTitle: '',
      expectedLabels: [],
    },
    {
      name: 'страница треда -> список статей серии',
      articlesMode: 'auto',
      pathname: '/blog/thread/guide',
      expectedVisible: true,
      expectedTitle: 'Гайд',
      expectedLabels: ['Пост с серией', 'Второй пост'],
    },
  ])(
    '$name',
    async ({ articlesMode, pathname, expectedVisible, expectedTitle, expectedLabels }) => {
      const payload = makeStub({
        settings: { navigationSlots: { contextPanel: { articles: articlesMode, side: 'right' } } },
        threads: [thread],
        articles: [articleBoth, articleSibling, articleOneHeading],
      });

      const resolved = await resolveSiteNavigation({
        payload,
        pathname,
        toggles: { 'module.blog': true },
        providers: [],
      });

      expect(resolved.contextPanel?.visible).toBe(expectedVisible);
      expect(resolved.contextPanel?.title).toBe(expectedTitle);
      expect(resolved.contextPanel?.side).toBe('right');
      expect((resolved.contextPanel?.items ?? []).map((n) => n.label)).toEqual(expectedLabels);
    },
  );

  it('обрабатывает обычные страницы: якоря, <2 якорей, hide, custom, global sidebarMenu и /shop', async () => {
    const customMenu: MenuDoc = {
      id: 'm-custom',
      slug: 'docs-side',
      title: 'Документация',
      items: [{ kind: 'link', label: 'Старт', href: '/docs/start' }],
    };
    const globalMenu: MenuDoc = {
      id: 'm-global',
      slug: 'site-side',
      title: 'Разделы сайта',
      items: [{ kind: 'link', label: 'О нас', href: '/about' }],
    };

    const pages = [
      {
        slug: 'home',
        _status: 'published',
        blocks: [
          { blockType: 'hero', blockName: 'features', heading: 'Возможности' },
          { blockType: 'prose', blockName: 'stack', title: 'Стек' },
        ],
      },
      {
        slug: 'single',
        _status: 'published',
        blocks: [{ blockType: 'hero', blockName: 'only', heading: 'Один' }],
      },
      {
        slug: 'hidden-side',
        _status: 'published',
        navigation: { sidebarMode: 'hide' },
        blocks: [
          { blockType: 'hero', blockName: 'a', heading: 'A' },
          { blockType: 'prose', blockName: 'b', heading: 'B' },
        ],
      },
      {
        slug: 'custom-side',
        _status: 'published',
        navigation: { sidebarMode: 'custom', sidebarMenu: 'm-custom' },
        blocks: [],
      },
    ];

    const payload = makeStub({ pages, menus: { 'm-custom': customMenu, 'm-global': globalMenu } });
    const home = await resolveSiteNavigation({
      payload,
      pathname: '/',
      toggles: {},
      providers: [],
    });
    expect(home.contextPanel?.visible).toBe(true);
    expect(home.contextPanel?.title).toBe('На этой странице');
    expect(home.contextPanel?.items.map((n) => n.href)).toEqual(['#features', '#stack']);

    const single = await resolveSiteNavigation({
      payload,
      pathname: '/single',
      toggles: {},
      providers: [],
    });
    expect(single.contextPanel?.visible).toBe(false);

    const hidden = await resolveSiteNavigation({
      payload,
      pathname: '/hidden-side',
      toggles: {},
      providers: [],
    });
    expect(hidden.contextPanel?.visible).toBe(false);

    const custom = await resolveSiteNavigation({
      payload,
      pathname: '/custom-side',
      toggles: {},
      providers: [],
    });
    expect(custom.contextPanel?.title).toBe('Документация');
    expect(custom.contextPanel?.items.map((n) => n.href)).toEqual(['/docs/start']);

    const payloadWithGlobal = makeStub({
      settings: { navigationSlots: { sidebarMenu: 'm-global' } },
      pages,
      menus: { 'm-custom': customMenu, 'm-global': globalMenu },
    });
    const withGlobal = await resolveSiteNavigation({
      payload: payloadWithGlobal,
      pathname: '/single',
      toggles: {},
      providers: [],
    });
    expect(withGlobal.contextPanel?.title).toBe('Разделы сайта');

    for (const special of ['/shop', '/shop/tools', '/video', '/video/abc', '/channel/demo']) {
      const res = await resolveSiteNavigation({
        payload: payloadWithGlobal,
        pathname: special,
        toggles: {},
        providers: [],
      });
      expect(res.contextPanel?.visible).toBe(false);
    }
  });

  it('не раскрывает черновик треда и проверяет глобальный sidebarMenu на /blog', async () => {
    const globalMenu: MenuDoc = {
      id: 'm-global',
      slug: 'site-side',
      title: 'Разделы сайта',
      items: [{ kind: 'link', label: 'О нас', href: '/about' }],
    };
    const payload = makeStub({
      settings: { navigationSlots: { sidebarMenu: 'm-global' } },
      threads: [draftThread],
      articles: [
        {
          slug: 'd1',
          title: 'D1',
          status: 'published',
          thread: draftThread,
          body: lexicalWithHeadings([]),
        },
        {
          slug: 'd2',
          title: 'D2',
          status: 'published',
          thread: draftThread,
          body: lexicalWithHeadings([]),
        },
      ],
      menus: { 'm-global': globalMenu },
    });

    const draftRes = await resolveSiteNavigation({
      payload,
      pathname: '/blog/thread/draft-guide',
      toggles: { 'module.blog': true },
      providers: [],
    });
    expect(draftRes.contextPanel?.visible).toBe(false);

    const blogRes = await resolveSiteNavigation({
      payload,
      pathname: '/blog',
      toggles: { 'module.blog': true },
      providers: [],
    });
    expect(blogRes.contextPanel?.title).toBe('Разделы сайта');
  });

  it('resolveSiteSitemap игнорирует провайдеры со scope: context', async () => {
    const payload = makeStub({
      pages: [
        {
          slug: 'home',
          blocks: [
            { blockType: 'hero', blockName: 'features', heading: 'Возможности' },
            { blockType: 'prose', blockName: 'stack', heading: 'Стек' },
          ],
        },
      ],
    });
    const entries = await resolveSiteSitemap({
      payload,
      baseUrl: 'https://example.com',
      toggles: {},
      providers: [pageHeadingsProvider, articleHeadingsProvider, blogThreadItemsProvider],
    });
    expect(entries).toEqual([]);
  });
});
