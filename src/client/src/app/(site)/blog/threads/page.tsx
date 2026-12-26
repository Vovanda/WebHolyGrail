import Link from 'next/link';

import { Breadcrumbs } from '@/blocks/primitives/Breadcrumbs';
import { AuthorBadge } from '@/blocks/primitives/Blog/AuthorBadge';
import { ThreadCard } from '@/blocks/primitives/Blog/ThreadCard';
import { SectionEyebrow } from '@/blocks/primitives/SectionEyebrow';
import { getSiteSettings, listThreadSummaries } from '@/lib/api-client';
import { groupThreadsByAuthor } from '@/lib/blog-navigation';
import { blogColumn, resolveBlogSettings } from '@/lib/blog-settings';

/**
 * /blog/threads — каталог публичных серий блога. SSR (R14).
 *
 * @remarks
 * Скрытые из общей ленты серии (`hideFromBlogFeed: true`) сюда не попадают —
 * они живут на странице автора `/blog/author/[slug]` и `/blog/author/[slug]/threads`.
 * Если среди публичных серий 2+ авторов, включается группировка по авторам;
 * иначе (0–1 автор, например `iso-vent.ru`) рисуется единая сетка без лишних заголовков.
 */
export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  return {
    alternates: { canonical: '/blog/threads' },
    title: 'Серии публикаций',
    description: 'Тематические серии и подборки материалов блога.',
  };
}

export default async function BlogThreadsPage() {
  const [settings, summaries] = await Promise.all([
    getSiteSettings(),
    listThreadSummaries({ excludeHidden: true, limit: 48 }),
  ]);

  const blogSettings = resolveBlogSettings(settings);
  const column = blogColumn(blogSettings.columnWidth);
  const visible = summaries.filter((item) => item.articlesCount > 0);
  const { grouped, groups } = groupThreadsByAuthor(visible);

  return (
    <main
      className={`mx-auto ${column.className} px-4 md:px-6 pt-2 pb-8 md:pt-4 md:pb-12 flex flex-col gap-6 md:gap-8`}
    >
      <Breadcrumbs
        items={[
          { label: 'Главная', href: '/' },
          { label: 'Блог', href: '/blog' },
          { label: 'Серии' },
        ]}
        currentPath="/blog/threads"
      />
      <h1 className="text-h2 font-display font-semibold text-ink tracking-tight">Серии</h1>

      {visible.length === 0 ? (
        <p className="text-muted">Опубликованных серий пока нет.</p>
      ) : grouped ? (
        <div className="flex flex-col gap-10">
          {groups.map((group) => (
            <section key={group.author?.slug ?? '__shared'} className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {group.author ? (
                  <>
                    <AuthorBadge author={group.author} variant="full" />
                    <Link
                      href={`/blog/author/${group.author.slug}/threads`}
                      className="text-sm text-accent hover:underline underline-offset-4"
                    >
                      Все серии автора →
                    </Link>
                  </>
                ) : (
                  <SectionEyebrow>Общие серии</SectionEyebrow>
                )}
              </div>
              <div className="grid justify-center gap-5 md:gap-6 [grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),22rem))]">
                {group.items.map(({ thread, articlesCount, lastPublishedAt }) => (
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
          ))}
        </div>
      ) : (
        <div className="grid justify-center gap-5 md:gap-6 [grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),22rem))]">
          {visible.map(({ thread, articlesCount, lastPublishedAt }) => (
            <ThreadCard
              key={thread.id}
              thread={thread}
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
