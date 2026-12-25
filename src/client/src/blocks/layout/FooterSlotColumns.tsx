'use client';

import Link from 'next/link';
import { Github } from 'lucide-react';
import { resolveNavSlot, type NavItem, type ResolvedSiteNavigation } from 'contracts';

import { useSiteNavigation } from './NavigationProvider';

/**
 * Клиентский остров колонок подвала, синхронизирующийся с `NavigationProvider`
 * при клиентских переходах по `<Link>`. Сам `Footer.tsx` остаётся Server Component (R14).
 */
export function FooterSlotColumns({
  siteName,
  tagline,
  githubUrl,
  docs,
  project,
  fallbackNavigation,
  legacyFallback,
}: {
  readonly siteName: string;
  readonly tagline?: string | undefined;
  readonly githubUrl?: string | undefined;
  readonly docs: readonly { readonly label: string; readonly href: string }[];
  readonly project: readonly { readonly label: string; readonly href: string }[];
  readonly fallbackNavigation?: ResolvedSiteNavigation | null | undefined;
  readonly legacyFallback: readonly NavItem[];
}) {
  const { navigation } = useSiteNavigation(fallbackNavigation);
  const footerSlot = resolveNavSlot(navigation ?? undefined, 'footer', legacyFallback);
  const settingsNav = footerSlot.items;
  const navGroups = settingsNav.filter((item) => item.children && item.children.length > 0);
  const flatLinks = settingsNav.filter((item) => !item.children || item.children.length === 0);

  const hasDocs = docs.length > 0;
  const hasProject = project.length > 0;
  const hasSettingsNav = !hasDocs && !hasProject && settingsNav.length > 0;
  const hasGroupedNav = hasSettingsNav && navGroups.length > 0;
  const columns =
    1 +
    (hasDocs ? 1 : 0) +
    (hasProject ? 1 : 0) +
    (hasGroupedNav ? navGroups.length + (flatLinks.length > 0 ? 1 : 0) : hasSettingsNav ? 1 : 0);
  const gridColsClass =
    columns >= 4
      ? 'md:grid-cols-4'
      : columns === 3
        ? 'md:grid-cols-3'
        : columns === 2
          ? 'md:grid-cols-2'
          : 'md:grid-cols-1';

  return (
    <div
      className={[
        // mobile = 2 cols (wordmark занимает full-width через col-span-2 ниже);
        // sm+ = 2 cols (wordmark тоже full-width на узких sm-tablets);
        // md+ = равные 1/2/3 cols
        'footer-center order-2 mx-auto w-full max-w-wide shrink-0 border-t border-border px-4 md:px-6 py-10 md:py-14 grid gap-6 md:gap-12 grid-cols-2',
        gridColsClass,
      ].join(' ')}
    >
      {/* Col 1 — wordmark + tagline. Full-width на mobile/sm (col-span-2),
        на md+ занимает свою равную колонку. */}
      <div className="col-span-2 md:col-span-1">
        <div className="font-display text-lg font-semibold text-ink">{siteName}</div>
        {tagline && <p className="mt-3 text-sm text-muted leading-relaxed max-w-xs">{tagline}</p>}
        {githubUrl && (
          <a
            href={githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${siteName} on GitHub`}
            className="icon-button icon-button--outlined mt-4"
          >
            <Github size={16} />
          </a>
        )}
      </div>

      {/* Col 2 — Документация (если есть) */}
      {hasDocs && (
        <nav>
          <div className="font-display font-semibold text-ink text-sm mb-3">Документация</div>
          <ul className="space-y-2">
            {docs.map((item) => (
              <li key={item.href}>
                <FooterLink href={item.href} label={item.label} />
              </li>
            ))}
          </ul>
        </nav>
      )}

      {/* Col 3 — Проект (если есть) */}
      {hasProject && (
        <nav>
          <div className="font-display font-semibold text-ink text-sm mb-3">Проект</div>
          <ul className="space-y-2">
            {project.map((item) => (
              <li key={item.href}>
                <FooterLink href={item.href} label={item.label} />
              </li>
            ))}
          </ul>
        </nav>
      )}

      {/* Fallback: если node.data не задал docsLinks/projectLinks — показываем
        слот footer (группы с children идут отдельными колонками, плоские — в «Навигация»). */}
      {hasGroupedNav &&
        navGroups.map((group) => (
          <nav key={group.id}>
            <div className="font-display font-semibold text-ink text-sm mb-3">
              {group.href ? <FooterLink href={group.href} label={group.label} /> : group.label}
            </div>
            <ul className="space-y-2">
              {group.children?.map((child) =>
                child.href ? (
                  <li key={child.id}>
                    <FooterLink href={child.href} label={child.label} />
                  </li>
                ) : null,
              )}
            </ul>
          </nav>
        ))}
      {hasSettingsNav && (!hasGroupedNav || flatLinks.length > 0) && (
        <nav>
          <div className="font-display font-semibold text-ink text-sm mb-3">Навигация</div>
          <ul className="space-y-2">
            {(hasGroupedNav ? flatLinks : settingsNav).map((item) =>
              item.href ? (
                <li key={item.id}>
                  <FooterLink href={item.href} label={item.label} />
                </li>
              ) : null,
            )}
          </ul>
        </nav>
      )}
    </div>
  );
}

function FooterLink({ href, label }: { readonly href: string; readonly label: string }) {
  const external = href.startsWith('http');
  return (
    <Link
      href={href}
      target={external ? '_blank' : undefined}
      rel={external ? 'noopener noreferrer' : undefined}
      className="text-sm text-muted hover:text-ink transition-colors"
    >
      {label}
    </Link>
  );
}
