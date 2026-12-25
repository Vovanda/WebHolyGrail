'use client';

import { usePathname } from 'next/navigation';

export interface WhgDemoNoticeLink {
  readonly label: string;
  readonly href: string;
}

export const WHG_SHOP_DEMO_NOTICE_TEXT =
  'Демо-витрина магазина · Товары и цены вымышленные, не оферта (ст. 437 ГК РФ)';

export const WHG_SHOP_DEMO_NOTICE_LINKS: readonly WhgDemoNoticeLink[] = [
  { label: 'Все демо', href: 'https://sawking.tech/demo' },
  { label: 'Хочу такой сайт', href: 'https://sawking.tech/sites' },
];

/** Показываем плашку только в разделе витрины магазина и корзине. */
export function isWhgDemoShopPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return pathname === '/shop' || pathname.startsWith('/shop/') || pathname === '/cart';
}

/**
 * Верхняя демо-плашка под шапкой для `/shop` и `/cart` витрины WHG.
 *
 * @remarks
 * Живёт в `blocks/domain/whg/` (`skip`-зона синка) и не едет в дочерние сайты.
 */
export function WhgShopDemoNoticeBar({
  pathnameOverride,
}: {
  readonly pathnameOverride?: string | null;
} = {}) {
  const routerPathname = usePathname();
  const pathname = pathnameOverride !== undefined ? pathnameOverride : routerPathname;
  if (!isWhgDemoShopPath(pathname)) return null;

  return (
    <div
      role="region"
      aria-label="Демо-режим магазина"
      data-part="demo-notice-bar"
      className="w-full border-b border-border/20 bg-accent text-accent-fg"
    >
      <div className="mx-auto flex max-w-wide flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 text-xs md:px-6 md:text-sm">
        <p className="m-0 font-medium leading-snug">{WHG_SHOP_DEMO_NOTICE_TEXT}</p>
        <nav aria-label="Ссылки студии" className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {WHG_SHOP_DEMO_NOTICE_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-8 items-center whitespace-nowrap font-semibold underline decoration-accent-fg/60 underline-offset-4 transition-opacity hover:opacity-85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-fg"
            >
              {link.label}
            </a>
          ))}
        </nav>
      </div>
    </div>
  );
}
