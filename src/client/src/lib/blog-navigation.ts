import type { BlogArticle, BlogAuthor, BlogTag, BlogThread, BlogThreadSummary } from 'contracts';

import type { Crumb } from '@/blocks/primitives/Breadcrumbs';

/**
 * Конечный автомат навигации блога: владелец треда, хлебные крошки и группировка серий.
 *
 * @remarks
 * Чистые функции без сети и БД (R11): одна причина меняться и 100% покрытие
 * параметрическими unit-тестами для всех веток (общий блог, мультиавторский сайт
 * со скрытыми из `/blog` тредами, сайт без авторов как `iso-vent.ru`).
 */

export type ThreadNavState = 'T_SHARED' | 'T_AUTHOR_PUBLIC' | 'T_AUTHOR_HIDDEN' | 'T_ORPHAN_HIDDEN';

export interface ResolvedThreadNav {
  readonly state: ThreadNavState;
  readonly owner: BlogAuthor | null;
}

/**
 * Определить владельца треда.
 *
 * @remarks
 * 1. Если у треда явно задан `thread.author` (populated объект с `slug`) — это владелец.
 * 2. Иначе (старые треды с `author = NULL`, R10) — если среди опубликованных статей
 *    треда есть ровно один уникальный автор, берём его.
 * 3. Иначе (пустой тред, статьи без автора как на `iso-vent.ru`, либо несколько разных авторов) — `null`.
 */
export function resolveThreadOwner(
  thread: Pick<BlogThread, 'author'>,
  articles: ReadonlyArray<Pick<BlogArticle, 'author'>> = [],
): BlogAuthor | null {
  if (isPopulatedAuthor(thread.author)) {
    return thread.author;
  }

  let singleAuthor: BlogAuthor | null = null;
  for (const article of articles) {
    if (!isPopulatedAuthor(article.author)) continue;
    if (!singleAuthor) {
      singleAuthor = article.author;
    } else if (singleAuthor.slug !== article.author.slug) {
      return null;
    }
  }
  return singleAuthor;
}

/** Классифицировать состояние треда в конечном автомате навигации. */
export function classifyThreadNav(
  thread: Pick<BlogThread, 'author' | 'hideFromBlogFeed'>,
  articles: ReadonlyArray<Pick<BlogArticle, 'author'>> = [],
): ResolvedThreadNav {
  const owner = resolveThreadOwner(thread, articles);
  const hidden = Boolean(thread.hideFromBlogFeed);

  if (hidden) {
    return {
      state: owner ? 'T_AUTHOR_HIDDEN' : 'T_ORPHAN_HIDDEN',
      owner,
    };
  }
  return {
    state: owner ? 'T_AUTHOR_PUBLIC' : 'T_SHARED',
    owner,
  };
}

/**
 * Хлебные крошки для страницы автора `/blog/author/[slug]`.
 *
 * @remarks
 * Если у автора есть открытые в `/blog` статьи (`hasPublicFeedArticles`), он
 * стоит под «Блог». Если все его материалы живут только в скрытых тредах
 * (как студийный автор `SawKing Tech`), крошка ведёт напрямую от «Главная»,
 * чтобы не уводить читателя в чужой личный `/blog`.
 */
export function buildAuthorBreadcrumbs(
  author: Pick<BlogAuthor, 'name' | 'slug'>,
  options: { readonly hasPublicFeedArticles: boolean; readonly linkSelf?: boolean },
): ReadonlyArray<Crumb> {
  const selfItem: Crumb = options.linkSelf
    ? { label: author.name, href: `/blog/author/${author.slug}` }
    : { label: author.name };

  if (!options.hasPublicFeedArticles) {
    return [{ label: 'Главная', href: '/' }, selfItem];
  }
  return [
    { label: 'Главная', href: '/' },
    { label: 'Блог', href: '/blog' },
    { label: 'Авторы', href: '/blog/authors' },
    selfItem,
  ];
}

/** Хлебные крошки для страницы всех тредов автора `/blog/author/[slug]/threads`. */
export function buildAuthorThreadsBreadcrumbs(
  author: Pick<BlogAuthor, 'name' | 'slug'>,
  options: { readonly hasPublicFeedArticles: boolean },
): ReadonlyArray<Crumb> {
  return [
    ...buildAuthorBreadcrumbs(author, {
      hasPublicFeedArticles: options.hasPublicFeedArticles,
      linkSelf: true,
    }),
    { label: 'Серии' },
  ];
}

/** Хлебные крошки для страницы треда `/blog/thread/[slug]`. */
export function buildThreadBreadcrumbs(
  thread: Pick<BlogThread, 'title' | 'slug' | 'author' | 'hideFromBlogFeed'>,
  articles: ReadonlyArray<Pick<BlogArticle, 'author'>> = [],
  options: { readonly linkSelf?: boolean } = {},
): ReadonlyArray<Crumb> {
  const { state, owner } = classifyThreadNav(thread, articles);
  const selfItem: Crumb = options.linkSelf
    ? { label: thread.title, href: `/blog/thread/${thread.slug}` }
    : { label: thread.title };

  switch (state) {
    case 'T_AUTHOR_HIDDEN':
      return [
        { label: 'Главная', href: '/' },
        { label: owner!.name, href: `/blog/author/${owner!.slug}` },
        selfItem,
      ];
    case 'T_AUTHOR_PUBLIC':
      return [
        { label: 'Главная', href: '/' },
        { label: 'Блог', href: '/blog' },
        { label: owner!.name, href: `/blog/author/${owner!.slug}` },
        selfItem,
      ];
    case 'T_SHARED':
      return [
        { label: 'Главная', href: '/' },
        { label: 'Блог', href: '/blog' },
        { label: 'Серии', href: '/blog/threads' },
        selfItem,
      ];
    case 'T_ORPHAN_HIDDEN':
      return [{ label: 'Главная', href: '/' }, { label: 'Блог', href: '/blog' }, selfItem];
  }
}

/** Хлебные крошки для страницы статьи `/blog/[slug]`. */
export function buildArticleBreadcrumbs(
  article: Pick<BlogArticle, 'title' | 'author' | 'thread'>,
  threadArticles: ReadonlyArray<Pick<BlogArticle, 'author'>> = [],
): ReadonlyArray<Crumb> {
  if (article.thread) {
    const contextArticles =
      threadArticles.length > 0
        ? threadArticles
        : article.author
          ? [{ author: article.author }]
          : [];
    return [
      ...buildThreadBreadcrumbs(article.thread, contextArticles, { linkSelf: true }),
      { label: article.title },
    ];
  }

  if (isPopulatedAuthor(article.author)) {
    return [
      { label: 'Главная', href: '/' },
      { label: 'Блог', href: '/blog' },
      { label: article.author.name, href: `/blog/author/${article.author.slug}` },
      { label: article.title },
    ];
  }

  return [
    { label: 'Главная', href: '/' },
    { label: 'Блог', href: '/blog' },
    { label: article.title },
  ];
}

/** Хлебные крошки для страницы тега `/blog/tag/[slug]`. */
export function buildTagBreadcrumbs(tag: Pick<BlogTag, 'label'>): ReadonlyArray<Crumb> {
  return [
    { label: 'Главная', href: '/' },
    { label: 'Блог', href: '/blog' },
    { label: 'Темы', href: '/blog/tags' },
    { label: tag.label },
  ];
}

export interface ThreadAuthorGroup {
  readonly author: BlogAuthor | null;
  readonly items: ReadonlyArray<BlogThreadSummary>;
}

/**
 * Сгруппировать серии по авторам для `/blog/threads`.
 *
 * @remarks
 * Если среди публичных серий 0 или 1 уникальный автор (как на `iso-vent.ru` или
 * одноавторском блоге), возвращаем `grouped: false` — страница рисует ровную
 * сетку без лишнего подзаголовка. При 2+ авторах включается группировка по
 * авторам, а серии без автора идут последней группой (`author: null`).
 */
export function groupThreadsByAuthor(summaries: ReadonlyArray<BlogThreadSummary>): {
  readonly grouped: boolean;
  readonly groups: ReadonlyArray<ThreadAuthorGroup>;
} {
  const bySlug = new Map<string, { author: BlogAuthor; items: BlogThreadSummary[] }>();
  const shared: BlogThreadSummary[] = [];

  for (const summary of summaries) {
    const author = isPopulatedAuthor(summary.thread.author) ? summary.thread.author : null;
    if (!author) {
      shared.push(summary);
      continue;
    }
    const bucket = bySlug.get(author.slug);
    if (bucket) {
      bucket.items.push(summary);
    } else {
      bySlug.set(author.slug, { author, items: [summary] });
    }
  }

  if (bySlug.size < 2) {
    return {
      grouped: false,
      groups: summaries.length > 0 ? [{ author: null, items: summaries }] : [],
    };
  }

  const groups: ThreadAuthorGroup[] = [...bySlug.values()];
  if (shared.length > 0) {
    groups.push({ author: null, items: shared });
  }
  return { grouped: true, groups };
}

function isPopulatedAuthor(value: unknown): value is BlogAuthor {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    typeof (value as BlogAuthor).slug === 'string' &&
    (value as BlogAuthor).slug.length > 0 &&
    typeof (value as BlogAuthor).name === 'string'
  );
}
