import Link from 'next/link';
import type { SiteNotice } from 'contracts';

/**
 * NoticeBar — верхняя полоса объявления под шапкой сайта.
 *
 * @remarks
 * Server Component (R14), только токены темы (R2). Если текст пустой — не рисуется.
 * Ставится в слот `top` внутри `SiteLayout` сразу под панелями шапки, чтобы
 * плавающий бургер `NavDrawer` всегда оставался ровно напротив `Header`.
 */
export function NoticeBar({ notice }: { readonly notice?: SiteNotice | null | undefined }) {
  const text = notice?.text?.trim();
  if (!text) return null;

  const isNeutral = notice?.tone === 'neutral';
  const links = (notice?.links ?? []).filter((item) => item?.label?.trim() && item?.href?.trim());

  const barClass = isNeutral
    ? 'border-b border-border bg-surface text-ink'
    : 'border-b border-border/20 bg-accent text-accent-fg';

  const linkClass = isNeutral
    ? 'inline-flex items-center whitespace-nowrap rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-accent transition-colors hover:border-accent'
    : 'inline-flex items-center whitespace-nowrap rounded-full border border-current/35 px-2.5 py-0.5 text-xs font-medium transition-opacity hover:opacity-85';

  return (
    <div data-part="notice-bar" role="region" aria-label="Объявление" className={barClass}>
      <div className="mx-auto flex w-full max-w-wide flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-2 text-xs md:px-6 md:text-sm">
        <p data-part="notice-text" className="min-w-0 font-medium leading-snug">
          {text}
        </p>
        {links.length > 0 && (
          <div data-part="notice-links" className="flex shrink-0 flex-wrap items-center gap-2">
            {links.map((item, idx) => {
              const href = item.href.trim();
              const label = item.label.trim();
              const isExternal = Boolean(item.external) || /^https?:\/\//i.test(href);
              if (isExternal) {
                return (
                  <a
                    key={`${href}-${idx}`}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkClass}
                  >
                    {label}
                  </a>
                );
              }
              return (
                <Link key={`${href}-${idx}`} href={href} className={linkClass}>
                  {label}
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
