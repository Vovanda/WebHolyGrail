import Link from 'next/link';
import { redirect } from 'next/navigation';

import { Breadcrumbs } from '@/blocks/primitives/Breadcrumbs';
import { getSiteSettings, listAllTags } from '@/lib/api-client';
import { blogColumn, resolveBlogSettings } from '@/lib/blog-settings';

/**
 * /blog/tags — каталог тем (тегов) блога. SSR (R14).
 */
export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  return {
    alternates: { canonical: '/blog/tags' },
    title: 'Темы',
    description: 'Все темы и рубрики материалов.',
  };
}

export default async function BlogTagsPage() {
  const [settings, tags] = await Promise.all([getSiteSettings(), listAllTags()]);
  if (tags.length === 0) redirect('/blog');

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
          { label: 'Темы' },
        ]}
        currentPath="/blog/tags"
      />
      <h1 className="text-h2 font-display font-semibold text-ink tracking-tight">Темы</h1>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tags.map((tag) => (
          <Link
            key={tag.id}
            href={`/blog/tag/${tag.slug}`}
            data-part="card"
            className="flex flex-col gap-1.5 rounded-xl border border-border bg-paper p-5 transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            <span className="text-h4 font-display font-semibold text-ink">{tag.label}</span>
            {tag.description && (
              <p className="text-sm text-muted line-clamp-2 leading-relaxed">{tag.description}</p>
            )}
          </Link>
        ))}
      </div>
    </main>
  );
}
