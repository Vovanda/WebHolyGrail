import Link from 'next/link';
import { notFound } from 'next/navigation';

import {
  getAuthorBySlug,
  getSiteSettings,
  listArticles,
  listThreadSummaries,
} from '@/lib/api-client';
import { buildAuthorBreadcrumbs } from '@/lib/blog-navigation';
import { blogColumn, resolveBlogSettings } from '@/lib/blog-settings';
import { Breadcrumbs } from '@/blocks/primitives/Breadcrumbs';
import { PostList } from '@/blocks/primitives/Blog/PostList';
import { ThreadCard } from '@/blocks/primitives/Blog/ThreadCard';
import { Pagination } from '@/blocks/primitives/Pagination';
import { SectionEyebrow } from '@/blocks/primitives/SectionEyebrow';
import { MediaImage } from '@/blocks/primitives/Media';

/**
 * /blog/author/[slug] — записи одного автора. SSR (R14).
 *
 * @remarks
 * На этот адрес ведёт имя автора в мете каждой записи, поэтому маршрут нужен
 * и одноавторским сайтам: без него ссылка под каждой записью упирается в 404.
 */
type Params = { slug: string };
type SearchParams = { page?: string };

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const author = await getAuthorBySlug(slug);
  if (!author) return {};
  return {
    alternates: { canonical: `/blog/author/${slug}` },
    title: author.name,
    description: author.bio ?? `Записи автора: ${author.name}.`,
  };
}

export default async function AuthorPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<SearchParams>;
}) {
  const { slug } = await params;
  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam ?? 1));

  const [author, settings] = await Promise.all([getAuthorBySlug(slug), getSiteSettings()]);
  if (!author) notFound();

  const blogSettings = resolveBlogSettings(settings);
  const column = blogColumn(blogSettings.columnWidth);
  const [{ docs, totalDocs, totalPages, page: currentPage }, publicFeedCheck, authorThreads] =
    await Promise.all([
      listArticles({
        page,
        limit: blogSettings.postsPerPage,
        sort: blogSettings.defaultSort,
        authorSlug: slug,
      }),
      listArticles({
        limit: 1,
        authorSlug: slug,
        excludeHiddenThreads: true,
      }),
      listThreadSummaries({ authorSlug: slug, limit: 12 }),
    ]);

  const nonEmptyThreads = authorThreads.filter((item) => item.articlesCount > 0);
  const visibleThreads = nonEmptyThreads.slice(0, 6);
  const breadcrumbs = buildAuthorBreadcrumbs(author, {
    hasPublicFeedArticles: publicFeedCheck.totalDocs > 0,
  });

  return (
    <main
      className={`mx-auto ${column.className} px-4 md:px-6 pt-2 pb-8 md:pt-4 md:pb-12 flex flex-col gap-6 md:gap-8`}
    >
      <Breadcrumbs items={breadcrumbs} currentPath={`/blog/author/${slug}`} />
      <header className="flex items-start gap-4">
        {author.avatar?.url && (
          <MediaImage
            media={author.avatar}
            place="64px"
            alt={author.avatar.alt ?? author.name}
            className="w-16 h-16 rounded-full object-cover shrink-0"
            loading="eager"
            /* Значок автора служебный: открывать его крупно незачем. */
            zoom={false}
          />
        )}
        <div className="flex flex-col gap-2 min-w-0">
          <h1 className="text-h2 font-display font-semibold text-ink tracking-tight">
            {author.name}
          </h1>
          {author.role && <p className="text-muted text-sm">{author.role}</p>}
          {author.bio && <p className="text-muted leading-relaxed">{author.bio}</p>}
          {author.links && author.links.length > 0 && (
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {author.links.map((link) => (
                <li key={link.url}>
                  <a
                    href={link.url}
                    className="text-accent-ink hover:underline underline-offset-4"
                    rel="me noopener"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </header>

      {visibleThreads.length > 0 && (
        <section className="flex flex-col gap-5">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <SectionEyebrow>Серии</SectionEyebrow>
            {nonEmptyThreads.length > visibleThreads.length && (
              <Link
                href={`/blog/author/${slug}/threads`}
                className="text-sm text-accent hover:underline underline-offset-4"
              >
                Все серии →
              </Link>
            )}
          </div>
          <div className="grid justify-center gap-5 md:gap-6 [grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),22rem))]">
            {visibleThreads.map(({ thread, articlesCount, lastPublishedAt }) => (
              <ThreadCard
                key={thread.id}
                thread={thread}
                showAuthor={false}
                articlesCount={articlesCount}
                lastPublishedAt={lastPublishedAt}
                variant="card"
              />
            ))}
          </div>
        </section>
      )}

      <div className="flex flex-col gap-5 md:gap-6">
        <SectionEyebrow aside={articleCount(totalDocs)}>Записи</SectionEyebrow>
        <PostList articles={docs} globalBlog={blogSettings} />
      </div>

      {totalPages > 1 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          hrefBuilder={(p) => (p === 1 ? `/blog/author/${slug}` : `/blog/author/${slug}?page=${p}`)}
        />
      )}
    </main>
  );
}

/** «1 запись» / «2 записи» / «5 записей». */
export function articleCount(count: number): string | null {
  if (count === 0) return null;
  const mod10 = count % 10;
  const mod100 = count % 100;
  let word = 'записей';
  if (mod10 === 1 && mod100 !== 11) word = 'запись';
  else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) word = 'записи';
  return `${count} ${word}`;
}
