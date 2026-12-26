import Link from 'next/link';
import { redirect } from 'next/navigation';

import { Breadcrumbs } from '@/blocks/primitives/Breadcrumbs';
import { MediaImage } from '@/blocks/primitives/Media';
import { getSiteSettings, listAllAuthors } from '@/lib/api-client';
import { blogColumn, resolveBlogSettings } from '@/lib/blog-settings';

/**
 * /blog/authors — каталог авторов блога. SSR (R14).
 *
 * @remarks
 * Если на сайте авторы не заведены (как на `iso-vent.ru`), страница уводит
 * на `/blog`, чтобы не держать пустой раздел.
 */
export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  return {
    alternates: { canonical: '/blog/authors' },
    title: 'Авторы',
    description: 'Авторы и редакции материалов.',
  };
}

export default async function BlogAuthorsPage() {
  const [settings, authors] = await Promise.all([getSiteSettings(), listAllAuthors()]);
  if (authors.length === 0) redirect('/blog');

  const blogSettings = resolveBlogSettings(settings);
  const column = blogColumn(blogSettings.columnWidth);

  return (
    <main
      className={`mx-auto ${column.className} px-4 md:px-6 pt-2 pb-8 md:pt-4 md:pb-12 flex flex-col gap-6 md:gap-8`}
    >
      <Breadcrumbs
        items={[
          { label: 'Главная', href: '/' },
          { label: 'Блог', href: '/blog' },
          { label: 'Авторы' },
        ]}
        currentPath="/blog/authors"
      />
      <h1 className="text-h2 font-display font-semibold text-ink tracking-tight">Авторы</h1>

      <div className="grid gap-5 md:gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {authors.map((author) => (
          <article
            key={author.id}
            data-part="card"
            className="group relative flex items-start gap-4 rounded-xl border border-border bg-paper p-5 transition-colors hover:border-border-strong focus-within:border-border-strong focus-within:ring-2 focus-within:ring-accent/40"
          >
            {author.avatar?.url && (
              <MediaImage
                media={author.avatar}
                place="56px"
                alt={author.avatar.alt ?? author.name}
                className="h-14 w-14 shrink-0 rounded-full object-cover"
                loading="lazy"
                zoom={false}
              />
            )}
            <div className="flex min-w-0 flex-col gap-1">
              <h2 className="text-h4 font-display font-semibold text-ink leading-snug">
                <Link
                  href={`/blog/author/${author.slug}`}
                  className="after:absolute after:inset-0 after:content-[''] group-hover:underline underline-offset-4 focus-visible:outline-none"
                >
                  {author.name}
                </Link>
              </h2>
              {author.role && <p className="text-sm text-muted">{author.role}</p>}
              {author.bio && (
                <p className="mt-1 text-sm text-muted/90 line-clamp-3 leading-relaxed">
                  {author.bio}
                </p>
              )}
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
