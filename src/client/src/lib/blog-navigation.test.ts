import { describe, expect, it } from 'vitest';
import type { BlogAuthor, BlogThread, BlogThreadSummary } from 'contracts';

import {
  buildArticleBreadcrumbs,
  buildAuthorBreadcrumbs,
  buildAuthorThreadsBreadcrumbs,
  buildTagBreadcrumbs,
  buildThreadBreadcrumbs,
  classifyThreadNav,
  groupThreadsByAuthor,
  resolveThreadOwner,
} from './blog-navigation';

const STUDIO: BlogAuthor = { id: 2, slug: 'sawking-tech', name: 'SawKing Tech' };
const VLADIMIR: BlogAuthor = { id: 1, slug: 'vladimir', name: 'Владимир Савкин' };

const baseThread = (overrides: Partial<BlogThread> = {}): BlogThread => ({
  id: 10,
  slug: 'modules',
  title: 'Модули и возможности',
  status: 'published',
  hideFromBlogFeed: false,
  ...overrides,
});

describe('resolveThreadOwner', () => {
  it('возвращает thread.author, когда поле явно задано', () => {
    const owner = resolveThreadOwner(baseThread({ author: STUDIO }), [{ author: VLADIMIR }]);
    expect(owner).toEqual(STUDIO);
  });

  it('выводит владельца из статей, когда thread.author пуст (R10) и автор единственный', () => {
    const owner = resolveThreadOwner(baseThread({ author: null }), [
      { author: STUDIO },
      { author: STUDIO },
    ]);
    expect(owner).toEqual(STUDIO);
  });

  it.each([
    { label: 'пустой тред без author', articles: [] },
    { label: 'статьи без авторов (iso-vent.ru)', articles: [{ author: null }, { author: null }] },
    {
      label: 'совместный тред нескольких авторов',
      articles: [{ author: STUDIO }, { author: VLADIMIR }],
    },
    {
      label: 'не-populated author id в thread',
      articles: [],
      threadAuthor: 42 as unknown as BlogAuthor,
    },
  ])('возвращает null для кейса: $label', ({ articles, threadAuthor }) => {
    const owner = resolveThreadOwner(baseThread({ author: threadAuthor ?? null }), articles);
    expect(owner).toBeNull();
  });
});

describe('classifyThreadNav и buildThreadBreadcrumbs', () => {
  it.each([
    {
      label: 'T_SHARED — публичный тред без автора (iso-vent.ru)',
      thread: baseThread({
        slug: 'intalstroy',
        title: 'ИНТАЛСТРОЙ',
        author: null,
        hideFromBlogFeed: false,
      }),
      articles: [{ author: null }],
      expectedState: 'T_SHARED',
      expectedCrumbs: [
        { label: 'Главная', href: '/' },
        { label: 'Блог', href: '/blog' },
        { label: 'Серии', href: '/blog/threads' },
        { label: 'ИНТАЛСТРОЙ' },
      ],
    },
    {
      label: 'T_AUTHOR_PUBLIC — публичный авторский тред',
      thread: baseThread({
        slug: 'notes',
        title: 'Заметки',
        author: VLADIMIR,
        hideFromBlogFeed: false,
      }),
      articles: [],
      expectedState: 'T_AUTHOR_PUBLIC',
      expectedCrumbs: [
        { label: 'Главная', href: '/' },
        { label: 'Блог', href: '/blog' },
        { label: 'Владимир Савкин', href: '/blog/author/vladimir' },
        { label: 'Заметки' },
      ],
    },
    {
      label: 'T_AUTHOR_HIDDEN — скрытый студийный тред (sawking.tech)',
      thread: baseThread({
        slug: 'modules',
        title: 'Модули',
        author: STUDIO,
        hideFromBlogFeed: true,
      }),
      articles: [],
      expectedState: 'T_AUTHOR_HIDDEN',
      expectedCrumbs: [
        { label: 'Главная', href: '/' },
        { label: 'SawKing Tech', href: '/blog/author/sawking-tech' },
        { label: 'Модули' },
      ],
    },
    {
      label: 'T_AUTHOR_HIDDEN через R10-вывод владельца из статей',
      thread: baseThread({
        slug: 'modules',
        title: 'Модули',
        author: null,
        hideFromBlogFeed: true,
      }),
      articles: [{ author: STUDIO }],
      expectedState: 'T_AUTHOR_HIDDEN',
      expectedCrumbs: [
        { label: 'Главная', href: '/' },
        { label: 'SawKing Tech', href: '/blog/author/sawking-tech' },
        { label: 'Модули' },
      ],
    },
    {
      label: 'T_ORPHAN_HIDDEN — скрытый тред без автора (edge case)',
      thread: baseThread({
        slug: 'orphan',
        title: 'Скрытый',
        author: null,
        hideFromBlogFeed: true,
      }),
      articles: [],
      expectedState: 'T_ORPHAN_HIDDEN',
      expectedCrumbs: [
        { label: 'Главная', href: '/' },
        { label: 'Блог', href: '/blog' },
        { label: 'Скрытый' },
      ],
    },
  ])('$label', ({ thread, articles, expectedState, expectedCrumbs }) => {
    expect(classifyThreadNav(thread, articles).state).toBe(expectedState);
    expect(buildThreadBreadcrumbs(thread, articles)).toEqual(expectedCrumbs);
  });
});

describe('buildArticleBreadcrumbs', () => {
  it('для статьи в скрытом студийном треде не уводит в /blog', () => {
    const thread = baseThread({ author: STUDIO, hideFromBlogFeed: true });
    const crumbs = buildArticleBreadcrumbs({
      title: 'Магазин на вашем сайте',
      author: STUDIO,
      thread,
    });
    expect(crumbs).toEqual([
      { label: 'Главная', href: '/' },
      { label: 'SawKing Tech', href: '/blog/author/sawking-tech' },
      { label: 'Модули и возможности', href: '/blog/thread/modules' },
      { label: 'Магазин на вашем сайте' },
    ]);
  });

  it('для одиночной статьи с автором включает ссылку на автора', () => {
    const crumbs = buildArticleBreadcrumbs({
      title: 'Личный пост',
      author: VLADIMIR,
      thread: null,
    });
    expect(crumbs).toEqual([
      { label: 'Главная', href: '/' },
      { label: 'Блог', href: '/blog' },
      { label: 'Владимир Савкин', href: '/blog/author/vladimir' },
      { label: 'Личный пост' },
    ]);
  });

  it('для одиночной статьи без автора оставляет Главная / Блог / Статья', () => {
    const crumbs = buildArticleBreadcrumbs({
      title: 'Заметка',
      author: null,
      thread: null,
    });
    expect(crumbs).toEqual([
      { label: 'Главная', href: '/' },
      { label: 'Блог', href: '/blog' },
      { label: 'Заметка' },
    ]);
  });
});

describe('buildAuthorBreadcrumbs, buildAuthorThreadsBreadcrumbs и buildTagBreadcrumbs', () => {
  it('автор с открытыми статьями стоит под Блог / Авторы', () => {
    expect(buildAuthorBreadcrumbs(VLADIMIR, { hasPublicFeedArticles: true })).toEqual([
      { label: 'Главная', href: '/' },
      { label: 'Блог', href: '/blog' },
      { label: 'Авторы', href: '/blog/authors' },
      { label: 'Владимир Савкин' },
    ]);
  });

  it('автор только со скрытыми тредами (SawKing Tech) стоит напрямую под Главная', () => {
    expect(buildAuthorBreadcrumbs(STUDIO, { hasPublicFeedArticles: false })).toEqual([
      { label: 'Главная', href: '/' },
      { label: 'SawKing Tech' },
    ]);
    expect(buildAuthorThreadsBreadcrumbs(STUDIO, { hasPublicFeedArticles: false })).toEqual([
      { label: 'Главная', href: '/' },
      { label: 'SawKing Tech', href: '/blog/author/sawking-tech' },
      { label: 'Серии' },
    ]);
  });

  it('крошки тега ведут через /blog/tags', () => {
    expect(buildTagBreadcrumbs({ label: 'Архитектура' })).toEqual([
      { label: 'Главная', href: '/' },
      { label: 'Блог', href: '/blog' },
      { label: 'Темы', href: '/blog/tags' },
      { label: 'Архитектура' },
    ]);
  });
});

describe('groupThreadsByAuthor', () => {
  const makeSummary = (id: number, author: BlogAuthor | null): BlogThreadSummary => ({
    thread: baseThread({ id, slug: `t-${id}`, title: `Серия ${id}`, author }),
    articlesCount: 2,
    lastPublishedAt: '2026-12-25T00:00:00Z',
  });

  it.each([
    { label: 'пустой список', items: [], grouped: false, groupCount: 0 },
    {
      label: '0 авторов (iso-vent.ru)',
      items: [makeSummary(1, null), makeSummary(2, null)],
      grouped: false,
      groupCount: 1,
    },
    {
      label: '1 автор + общие серии',
      items: [makeSummary(1, VLADIMIR), makeSummary(2, null)],
      grouped: false,
      groupCount: 1,
    },
    {
      label: '2 автора — группировка включается',
      items: [makeSummary(1, VLADIMIR), makeSummary(2, STUDIO), makeSummary(3, VLADIMIR)],
      grouped: true,
      groupCount: 2,
    },
    {
      label: '2 автора + общие серии в конце',
      items: [makeSummary(1, VLADIMIR), makeSummary(2, null), makeSummary(3, STUDIO)],
      grouped: true,
      groupCount: 3,
    },
  ])('$label', ({ items, grouped, groupCount }) => {
    const res = groupThreadsByAuthor(items);
    expect(res.grouped).toBe(grouped);
    expect(res.groups).toHaveLength(groupCount);
    if (grouped && items.some((x) => !x.thread.author)) {
      expect(res.groups.at(-1)?.author).toBeNull();
    }
  });
});
