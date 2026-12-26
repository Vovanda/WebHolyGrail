import Link from 'next/link';
import { Github } from 'lucide-react';
import {
  type BlockNode,
  isModuleEnabled,
  resolveNavSlot,
  shopSettings,
  siteNav,
  type SiteSettings,
} from 'contracts';

import { HeaderDrawerAwareGroup, HeaderNav } from './HeaderNav';
import { NavSlotVisibility } from './NavigationProvider';
import { ThemeToggle } from './ThemeToggle';
import { BrandMark } from '@/blocks/primitives/BrandMark';
import { RowSlitGlow } from '@/blocks/primitives/RowSlitGlow';
import { HeaderCart } from '@/blocks/primitives/Shop/HeaderCart';

/**
 * Header — шапка сайта: знак, меню и кнопки.
 *
 * @remarks
 * Композиция (desktop):
 *   [Wordmark (mark + siteName)] — [mainNav центр] — [GitHub · заказы · корзина · ThemeToggle · CTA]
 *
 * Композиция (mobile):
 *   [Wordmark] — [заказы · корзина · ThemeToggle] (nav уходит в NavDrawer если он сконфигурирован
 *   в SiteSettings.layout, бургер живёт в самом NavDrawer-блоке).
 *
 * Опциональные поля из `node.data` (per-block override):
 *   - `githubUrl?: string` — иконка-ссылка на репо (если нет — иконка скрыта).
 *   - `primaryCta?: { label: string; href: string }` — primary CTA-кнопка
 *     справа от ThemeToggle (если нет — кнопки нет).
 *
 * SiteSettings.theme.userToggle контролирует видимость ThemeToggle (по умолчанию true).
 * Заказы и корзина - когда включён модуль магазина (`HeaderCart`).
 */

export interface HeaderData {
  readonly githubUrl?: string;
  readonly primaryCta?: { readonly label: string; readonly href: string };
}

export function Header({
  node,
  settings,
}: {
  readonly node: BlockNode & { data?: HeaderData };
  readonly settings: SiteSettings;
}) {
  const data = node.data ?? {};
  // Пункт каталога появляется сам, пока магазин включён (siteNav).
  const fallbackNav = siteNav(settings);
  const slot = resolveNavSlot(settings.navigation, 'header', fallbackNav);
  const drawerSlot = resolveNavSlot(settings.navigation, 'drawer', fallbackNav);
  const hasContactsOrSocial =
    Boolean(settings.contacts?.phone || settings.contacts?.email || settings.contacts?.hours) ||
    (settings.social?.length ?? 0) > 0;
  const hasDrawer = drawerSlot.visible && (drawerSlot.items.length > 0 || hasContactsOrSocial);
  const showThemeToggle = settings.theme?.userToggle ?? true;
  const githubUrl = data.githubUrl;
  const cta = data.primaryCta;
  const shop = isModuleEnabled(settings.toggles ?? {}, 'shop');

  return (
    <NavSlotVisibility
      slot="header"
      fallbackNavigation={settings.navigation}
      fallbackItems={fallbackNav}
    >
      {/*
        Шапка настоящая - по ширине средней секции: в ней знак, меню и кнопки.
        Влево и вправо от неё идёт её же продолжение - та же полоса с той же
        чертой понизу, только пустая. Глазами это одна шапка во всю ширину окна.

        Продолжения лежат ниже боковой панели: она приезжает и закрывает их
        собой. Сама шапка выше панели - её не перекрыть.

        По умолчанию шапка уезжает вместе со страницей, а наверху остаётся одна
        кнопка меню. Владелец включает липкость галочкой в настройках сайта,
        когда меню должно быть под рукой всё время.
      */}
      <header className="relative flex w-full text-ink">
        <RowSlitGlow outerColor="var(--header-bg)" innerColor="var(--header-bg)" />
        <span
          aria-hidden="true"
          data-wing="left"
          className="header-side order-1 flex-1 min-w-0 overflow-hidden border-b border-border"
        />
        <span
          aria-hidden="true"
          data-wing="right"
          className="header-side order-3 flex-1 min-w-0 overflow-hidden border-b border-border"
        />

        <div className="header-center order-2 mx-auto flex h-[var(--header-height)] w-full max-w-wide shrink-0 items-center gap-3 border-b border-border pl-4 pr-16 md:gap-4 md:pl-6 md:pr-20">
          {/* Wordmark — inline SVG mark + siteName */}
          <Link
            href="/"
            className="flex min-w-0 shrink items-center gap-2.5 sm:gap-3 group"
            aria-label={settings.siteName ?? 'На главную'}
          >
            <BrandMark
              logo={settings.logo}
              siteName={settings.siteName ?? 'Сайт'}
              size={36}
              className="shrink-0 group-hover:opacity-90 transition-opacity"
            />
            <span className="truncate font-display text-base md:text-lg font-semibold tracking-tight text-ink">
              {settings.siteName ?? 'Сайт'}
            </span>
          </Link>

          {/* Nav — center, desktop only */}
          {/*
            Меню занимает остаток полосы и не вылезает за неё: когда боковая панель ужала
            среднюю секцию, лишние пункты обрезаются, а не ложатся поверх панели. Пока места
            хватает, ряд стоит по центру (mx-auto схлопывается, когда ряд шире полосы).
          */}
          <nav className="hidden lg:block min-w-0 flex-1 overflow-x-clip overflow-y-visible text-sm">
            <HeaderNav items={slot.items} liveSlot="header" fallbackItems={fallbackNav} />
          </nav>

          {/* Right — GitHub · заказы · корзина · ThemeToggle · CTA.
              Когда на сайте включён NavDrawer, незапиненные дубли (GitHub, ThemeToggle + доменная искра)
              скрываются на узкой мобилке (< 640px), чтобы не толкаться с логотипом и бургером. */}
          <div className="ml-auto lg:ml-0 flex shrink-0 items-center gap-1 md:gap-2">
            {shop && <HeaderCart cartHref={shopSettings(settings.shop).cartHref} />}
            {(githubUrl || showThemeToggle) && (
              <HeaderDrawerAwareGroup
                initialHasDrawer={hasDrawer}
                fallbackItems={fallbackNav}
                hasContactsOrSocial={hasContactsOrSocial}
              >
                {githubUrl && (
                  <a
                    href={githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="GitHub repository"
                    className="icon-button"
                  >
                    <Github size={18} />
                  </a>
                )}
                {showThemeToggle && <ThemeToggle />}
              </HeaderDrawerAwareGroup>
            )}
            {cta && (
              <Link
                href={cta.href}
                target={cta.href.startsWith('http') ? '_blank' : undefined}
                rel={cta.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                className="hidden md:inline-flex items-center px-4 py-2 rounded-md bg-accent text-accent-fg text-sm font-medium hover:bg-accent-hover transition-colors whitespace-nowrap"
              >
                {cta.label}
              </Link>
            )}
          </div>
        </div>
      </header>
    </NavSlotVisibility>
  );
}
