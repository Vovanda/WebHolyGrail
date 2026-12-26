import Link from 'next/link';

import { Breadcrumbs } from '@/blocks/primitives/Breadcrumbs';
import {
  getSiteSettings,
  listAllAuthors,
  listAllTags,
  listArticles,
  listThreadSummaries,
} from '@/lib/api-client';
import { blogColumn, resolveBlogSettings } from '@/lib/blog-settings';
import { PostList } from '@/blocks/primitives/Blog/PostList';
import { Pagination } from '@/blocks/primitives/Pagination';
import { SectionEyebrow } from '@/blocks/primitives/SectionEyebrow';

/**
 * /blog — список последних опубликованных статей с pagination.
 *
 * SSR (R14). Параметры:
 *   ?page=N  → pagination
 *
 * TODO в follow-up:
 *   - ?tags=a,b — multi-tag filter (нужен FilterBar primitive)
 *   - ?thread=x / ?author=x / ?year=Y&month=M
 *   - hero для featured post (SiteSettings.blog.featuredPostId)
 */
type SearchParams = { page?: string };

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  return {
    alternates: { canonical: '/blog' },
    title: 'Блог',
    description: 'Статьи и материалы блога.',
  };
}

export default async function BlogIndexPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const page = Math.max(1, Number(params.page ?? 1));
  const settings = await getSiteSettings();
  const blogSettings = resolveBlogSettings(settings);
  const column = blogColumn(blogSettings.columnWidth);

  const [{ docs, totalPages, page: currentPage }, publicThreads, authors, tags] = await Promise.all(
    [
      listArticles({
        page,
        limit: blogSettings.postsPerPage,
        sort: blogSettings.defaultSort,
        excludeHiddenThreads: true,
      }),
      listThreadSummaries({ excludeHidden: true, limit: 1 }),
      listAllAuthors(),
      listAllTags(),
    ],
  );

  const navLinks: ReadonlyArray<{ readonly href: string; readonly label: string }> = [
    ...(publicThreads.length > 0 ? [{ href: '/blog/threads', label: 'Серии' }] : []),
    ...(authors.length > 0 ? [{ href: '/blog/authors', label: 'Авторы' }] : []),
    ...(tags.length > 0 ? [{ href: '/blog/tags', label: 'Темы' }] : []),
  ];

  return (
    <main
      className={`mx-auto ${column.className} px-4 md:px-6 pt-2 pb-8 md:pt-4 md:pb-12 flex flex-col gap-6 md:gap-8`}
    >
      <Breadcrumbs
        items={[{ label: 'Главная', href: '/' }, { label: 'Блог' }]}
        currentPath="/blog"
      />
      <header className="flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="text-h2 font-display font-semibold text-ink tracking-tight">Блог</h1>
        {navLinks.length > 0 && (
          <nav aria-label="Разделы блога" className="flex flex-wrap items-center gap-2">
            {navLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="inline-flex min-h-[2.25rem] items-center rounded-full border border-border px-3.5 py-1 text-sm text-muted transition-colors hover:border-border-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        )}
      </header>

      <div className="flex flex-col gap-5 md:gap-6">
        <SectionEyebrow aside={listSubtitle(docs.length)}>Последние</SectionEyebrow>
        <PostList articles={docs} globalBlog={blogSettings} featured={currentPage === 1} />
      </div>

      {totalPages > 1 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          hrefBuilder={(p) => (p === 1 ? '/blog' : `/blog?page=${p}`)}
        />
      )}
    </main>
  );
}

function listSubtitle(count: number): string | null {
  if (count === 0) return null;
  const mod10 = count % 10;
  const mod100 = count % 100;
  let word = 'статей';
  if (mod10 === 1 && mod100 !== 11) word = 'статья';
  else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) word = 'статьи';
  return `${count} ${word}`;
}
