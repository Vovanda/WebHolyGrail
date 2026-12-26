import { notFound } from 'next/navigation';

import { Breadcrumbs } from '@/blocks/primitives/Breadcrumbs';
import { AuthorBadge } from '@/blocks/primitives/Blog/AuthorBadge';
import { ThreadCard } from '@/blocks/primitives/Blog/ThreadCard';
import {
  getAuthorBySlug,
  getSiteSettings,
  listArticles,
  listThreadSummaries,
} from '@/lib/api-client';
import { buildAuthorThreadsBreadcrumbs } from '@/lib/blog-navigation';
import { blogColumn, resolveBlogSettings } from '@/lib/blog-settings';

/**
 * /blog/author/[slug]/threads — чистый SEO-маршрут всех серий конкретного автора
 * (включая скрытые из общей ленты `/blog`). SSR (R14).
 */
type Params = { slug: string };

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const author = await getAuthorBySlug(slug);
  if (!author) return {};
  return {
    alternates: { canonical: `/blog/author/${slug}/threads` },
    title: `Серии — ${author.name}`,
    description: `Все серии публикаций автора ${author.name}.`,
  };
}

export default async function AuthorThreadsPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const [author, settings] = await Promise.all([getAuthorBySlug(slug), getSiteSettings()]);
  if (!author) notFound();

  const blogSettings = resolveBlogSettings(settings);
  const column = blogColumn(blogSettings.columnWidth);
  const [summaries, publicFeedCheck] = await Promise.all([
    listThreadSummaries({ authorSlug: slug, limit: 48 }),
    listArticles({ limit: 1, authorSlug: slug, excludeHiddenThreads: true }),
  ]);

  const visible = summaries.filter((item) => item.articlesCount > 0);
  const breadcrumbs = buildAuthorThreadsBreadcrumbs(author, {
    hasPublicFeedArticles: publicFeedCheck.totalDocs > 0,
  });

  return (
    <main
      className={`mx-auto ${column.className} px-4 md:px-6 pt-2 pb-8 md:pt-4 md:pb-12 flex flex-col gap-6 md:gap-8`}
    >
      <Breadcrumbs items={breadcrumbs} currentPath={`/blog/author/${slug}/threads`} />

      <header className="flex flex-col gap-3">
        <AuthorBadge author={author} variant="full" />
        <h1 className="text-h2 font-display font-semibold text-ink tracking-tight">
          Серии публикаций
        </h1>
      </header>

      {visible.length === 0 ? (
        <p className="text-muted">У этого автора пока нет опубликованных серий.</p>
      ) : (
        <div className="grid justify-center gap-5 md:gap-6 [grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),22rem))]">
          {visible.map(({ thread, articlesCount, lastPublishedAt }) => (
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
      )}
    </main>
  );
}
