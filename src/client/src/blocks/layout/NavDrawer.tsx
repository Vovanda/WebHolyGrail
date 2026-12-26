'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { type BlockNode, resolveNavSlot, siteNav, type SiteSettings } from 'contracts';

import { BrandMark } from '@/blocks/primitives/BrandMark';
import { isMenuHrefActive, sliceSubmenuItems, toSamePageHashHref } from '@/lib/menu-limits';

import { useSiteNavigation } from './NavigationProvider';
import { ThemeToggle } from './ThemeToggle';
import { SocialIcon } from '@/blocks/primitives/SocialIcon';

/**
 * NavDrawer — боковая drawer-панель с навигацией.
 *
 * Sticky-бургер всегда виден. Overlay с blur+fade. Drawer плавно выезжает с
 * translateX. Cодержимое: nav-пункты (разделённые тонкой линией) + footer-блок
 * с контактами (телефон/email/часы) и SVG-иконками соцсетей. Источник правды —
 * `settings` из CMS (R0).
 */
export interface NavDrawerData {
  /** На какой стороне закреплён drawer. По умолчанию right (правша, см. memory). */
  readonly side?: 'left' | 'right';
  /** Ширина drawer в px. По умолчанию 280. */
  readonly width?: number;
}

export function NavDrawer({
  node,
  settings,
}: {
  readonly node: BlockNode & { data?: NavDrawerData };
  readonly settings: SiteSettings;
}) {
  const side = node.data?.side ?? 'right';
  const width = node.data?.width ?? 280;
  const { navigation, currentPath } = useSiteNavigation(settings.navigation);
  // Пункт каталога появляется сам, пока магазин включён (siteNav).
  const slot = resolveNavSlot(
    navigation ?? settings.navigation ?? undefined,
    'drawer',
    siteNav(settings),
  );
  const nav = slot.items;
  const phone = settings.contacts?.phone;
  const email = settings.contacts?.email;
  const hours = settings.contacts?.hours;
  const social = settings.social ?? [];
  const showThemeToggle = settings.theme?.userToggle ?? true;

  const [open, setOpen] = useState(false);
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setOpen(false);
    setExpandedMap({});
  }, [currentPath]);

  useEffect(() => {
    const onExternalClose = () => setOpen(false);
    window.addEventListener('whg:nav-drawer-close', onExternalClose);
    return () => window.removeEventListener('whg:nav-drawer-close', onExternalClose);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open]);

  const isLeft = side === 'left';

  // Кнопка без содержимого — обещание, которого панель не выполняет: посетитель
  // жмёт бургер и получает пустоту. На свежем сайте меню и контакты ещё не
  // заполнены, поэтому проверяем перед отрисовкой, а не полагаемся на то, что
  // владелец успел всё внести.
  if (!slot.visible) return null;
  const hasContent = nav.length > 0 || Boolean(phone || email || hours) || social.length > 0;
  if (!hasContent) return null;

  return (
    // Бургер видим на всех viewport. На desktop drawer дополняет header-nav
    // (соцсети, контакты, дополнительные ссылки).
    <div>
      <button
        type="button"
        data-part="nav-drawer-toggle"
        data-side={side}
        aria-label={open ? 'Закрыть меню' : 'Открыть меню'}
        aria-expanded={open}
        aria-hidden={open}
        tabIndex={open ? -1 : 0}
        onClick={() => setOpen((v) => !v)}
        className={[
          // Вид у всех кнопок-действий один и описан в стилях: они стоят в одной
          // полосе по верху окна и разными читались бы как чужие друг другу.
          // Кнопка остаётся в DOM, чтобы :has([data-part='nav-drawer-toggle']) в globals.css
          // сохранял геометрию шапки; при открытом drawer'е закрытие идёт кнопкой внутри шапки aside.
          'action-button action-button--floating yarl__no_scroll_padding z-50',
          open ? 'invisible pointer-events-none' : '',
          isLeft
            ? 'left-[calc(var(--floating-inset-left,var(--side-gutter,0px))+16px)] md:left-[calc(var(--floating-inset-left,var(--side-gutter,0px))+24px)]'
            : 'left-[calc(var(--vw,100vw)-var(--floating-inset-right,var(--side-gutter,0px))-16px-var(--action-button-size,2.25rem))] md:left-[calc(var(--vw,100vw)-var(--floating-inset-right,var(--side-gutter,0px))-24px-var(--action-button-size,2.25rem))]',
        ].join(' ')}
      >
        <IconBurger />
      </button>

      <div
        role="presentation"
        aria-hidden={!open}
        onClick={() => setOpen(false)}
        className={[
          'fixed inset-0 z-40 bg-ink/60 backdrop-blur-sm',
          'transition-opacity duration-300 ease-out',
          open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none',
        ].join(' ')}
      />

      <aside
        aria-label="Главная навигация"
        aria-hidden={!open}
        className={[
          // open=false → 'hidden' (display:none) для гарантированного скрытия.
          // translate-x-full сам по себе не всегда работает в SSR + некоторых
          // Tailwind JIT edge-cases (особенно с custom width через style).
          'fixed top-0 bottom-0 z-50 flex-col text-ink',
          'shadow-2xl transition-transform duration-300 ease-out',
          isLeft ? 'left-0 border-r border-border' : 'right-0 border-l border-border',
          open ? 'flex translate-x-0' : 'hidden',
        ].join(' ')}
        style={{
          /* На широком окне полотно тянется от края содержимого (или открытой панели
             своей стороны) до края окна; не хватает поля - минимальная ширина колонки. */
          width: isLeft
            ? `max(${width}px, calc(var(--floating-inset-left, var(--side-gutter, 0px)) - var(--side-panel-left, 0px)))`
            : `max(${width}px, calc(var(--floating-inset-right, var(--side-gutter, 0px)) - var(--side-panel-right, 0px)))`,
          background: 'var(--color-page-bg)',
        }}
      >
        {/* Header drawer — той же высоты что Header сайта (py-3 + h-11/12).
            Лого по центру и кликабельно → главная. */}
        {/* Drawer header — высота и отступы как у sticky-Header сайта
            (py-3 + h-9 monogram = 60px, pl-4 md:pl-6) для visual continuity. */}
        <div
          className={[
            "relative flex h-[var(--header-height)] shrink-0 items-center gap-2 pl-4 pr-3 after:content-[''] after:absolute after:bottom-0 after:inset-x-6 after:h-px after:bg-border",
            isLeft ? 'ml-auto' : '',
          ].join(' ')}
          style={{ width }}
        >
          <Link
            href="/"
            onClick={() => setOpen(false)}
            aria-label={settings.siteName ?? 'На главную'}
            className="flex min-w-0 flex-1 items-center gap-2"
          >
            <BrandMark logo={settings.logo} siteName={settings.siteName ?? 'Сайт'} size={32} />
            <span className="truncate font-display font-semibold text-ink text-[15px]">
              {settings.siteName ?? 'Сайт'}
            </span>
          </Link>

          {/* Смена темы и крестик закрытия в шапке drawer: всегда видны поверх полотна на любой ширине. */}
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {showThemeToggle && <ThemeToggle />}
            <button
              type="button"
              data-part="nav-drawer-close"
              aria-label="Закрыть меню"
              onClick={() => setOpen(false)}
              className="action-button shrink-0"
            >
              <IconX />
            </button>
          </div>
        </div>

        {/* Прокручивается всё содержимое разом, а не только список пунктов:
            иначе на телефоне в альбомной ориентации меню из десятка пунктов
            зажимается в узкую полосу, потому что контакты занимают низ панели. */}
        <div className="flex-1 overflow-y-auto">
          {/* Колонка пунктов и контактов остаётся фиксированной ширины у содержимого,
              даже когда полотно меню тянется до края широкого окна. */}
          <div
            data-part="nav-drawer-column"
            className={isLeft ? 'ml-auto' : undefined}
            style={{ width }}
          >
            {/* Nav-пункты — разделители с отступом от краёв, выраженный hover и подсветка текущей страницы */}
            <nav>
              <ul>
                {nav.map((item) => {
                  const isSelfActive = isMenuHrefActive(item.href, currentPath);
                  const validChildren = (item.children ?? []).filter((c) => Boolean(c.href));
                  const hasChildren = validChildren.length > 0;
                  const hasActiveChild = validChildren.some((c) =>
                    isMenuHrefActive(c.href, currentPath),
                  );
                  const isExpanded = expandedMap[item.id] ?? hasActiveChild;
                  const toggleSubmenu = () =>
                    setExpandedMap((prev) => ({
                      ...prev,
                      [item.id]: !(prev[item.id] ?? hasActiveChild),
                    }));
                  const { visible: visibleChildren, overflowCount } = item.href
                    ? sliceSubmenuItems(validChildren, currentPath)
                    : { visible: validChildren, overflowCount: 0 };
                  const submenuId = `nav-drawer-sub-${item.id}`;
                  return (
                    <li
                      key={item.id}
                      className="relative after:content-[''] after:absolute after:bottom-0 after:inset-x-6 after:h-px after:bg-border last:after:hidden"
                    >
                      {item.href ? (
                        <div className="group relative flex items-center">
                          <span
                            aria-hidden
                            className={[
                              'absolute left-0 top-0 bottom-0 w-1 bg-accent transition-opacity',
                              isSelfActive || hasActiveChild
                                ? 'opacity-100'
                                : 'opacity-0 group-hover:opacity-100',
                            ].join(' ')}
                          />
                          {(() => {
                            const samePageHash = !item.external
                              ? toSamePageHashHref(item.href, currentPath)
                              : null;
                            const linkClass = [
                              'flex flex-1 min-w-0 items-center py-4 pl-6 font-display text-lg transition-colors',
                              hasChildren ? 'pr-2' : 'pr-6',
                              'hover:bg-surface-hover hover:text-ink active:bg-accent-soft',
                              isSelfActive
                                ? 'bg-accent-soft font-semibold text-accent-ink'
                                : hasActiveChild
                                  ? 'font-semibold text-ink'
                                  : 'text-ink',
                            ].join(' ');
                            return samePageHash ? (
                              <a
                                href={samePageHash}
                                onClick={() => setOpen(false)}
                                className={linkClass}
                              >
                                <span className="truncate">{item.label}</span>
                              </a>
                            ) : (
                              <Link
                                href={item.href}
                                aria-current={isSelfActive ? 'page' : undefined}
                                target={item.external ? '_blank' : undefined}
                                rel={item.external ? 'noopener noreferrer' : undefined}
                                onClick={() => setOpen(false)}
                                className={linkClass}
                              >
                                <span className="truncate">{item.label}</span>
                              </Link>
                            );
                          })()}
                          {hasChildren && (
                            <button
                              type="button"
                              data-part="nav-drawer-submenu-toggle"
                              aria-expanded={isExpanded}
                              aria-controls={submenuId}
                              aria-label={
                                isExpanded
                                  ? `Свернуть раздел ${item.label}`
                                  : `Раскрыть раздел ${item.label}`
                              }
                              onClick={toggleSubmenu}
                              className="mr-3 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-hover hover:text-ink active:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                            >
                              <IconChevronDown rotated={isExpanded} />
                            </button>
                          )}
                        </div>
                      ) : hasChildren ? (
                        <button
                          type="button"
                          data-part="nav-drawer-submenu-toggle"
                          aria-expanded={isExpanded}
                          aria-controls={submenuId}
                          onClick={toggleSubmenu}
                          className={[
                            'group relative flex w-full items-center justify-between gap-2 px-6 py-4 text-left font-display text-lg transition-colors',
                            'hover:bg-surface-hover hover:text-ink active:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
                            hasActiveChild ? 'font-semibold text-ink' : 'text-ink',
                          ].join(' ')}
                        >
                          <span
                            aria-hidden
                            className={[
                              'absolute left-0 top-0 bottom-0 w-1 bg-accent transition-opacity',
                              hasActiveChild ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
                            ].join(' ')}
                          />
                          <span className="truncate">{item.label}</span>
                          <IconChevronDown rotated={isExpanded} />
                        </button>
                      ) : (
                        <div className="px-6 py-4 font-display text-lg text-ink">{item.label}</div>
                      )}

                      {hasChildren && isExpanded && (
                        <ul id={submenuId} className="pb-2">
                          {visibleChildren.map((child) => {
                            if (!child.href) return null;
                            const isChildActive = isMenuHrefActive(child.href, currentPath);
                            const childSamePageHash = !child.external
                              ? toSamePageHashHref(child.href, currentPath)
                              : null;
                            const childLinkClass = [
                              'relative block py-2 pl-10 pr-6 font-display text-sm transition-colors',
                              'hover:bg-surface-hover hover:text-ink active:bg-accent-soft',
                              isChildActive
                                ? "bg-accent-soft font-semibold text-accent-ink before:content-[''] before:absolute before:left-0 before:inset-y-1 before:w-1 before:bg-accent"
                                : 'text-muted',
                            ].join(' ');
                            return (
                              <li key={child.id}>
                                {childSamePageHash ? (
                                  <a
                                    href={childSamePageHash}
                                    onClick={() => setOpen(false)}
                                    className={childLinkClass}
                                  >
                                    {child.label}
                                  </a>
                                ) : (
                                  <Link
                                    href={child.href}
                                    aria-current={isChildActive ? 'page' : undefined}
                                    target={child.external ? '_blank' : undefined}
                                    rel={child.external ? 'noopener noreferrer' : undefined}
                                    onClick={() => setOpen(false)}
                                    className={childLinkClass}
                                  >
                                    {child.label}
                                  </Link>
                                )}
                              </li>
                            );
                          })}
                          {overflowCount > 0 && item.href && (
                            <li>
                              <Link
                                href={item.href}
                                target={item.external ? '_blank' : undefined}
                                rel={item.external ? 'noopener noreferrer' : undefined}
                                onClick={() => setOpen(false)}
                                className="block py-2 pl-10 pr-6 font-display text-sm font-medium text-accent-ink transition-colors hover:bg-surface-hover active:bg-accent-soft"
                              >
                                Остальные ({overflowCount}) →
                              </Link>
                            </li>
                          )}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            </nav>

            {/* Контакты + соцсети — сразу под меню, не прижатые ко дну */}
            {(phone || email || hours || social.length > 0) && (
              <div className="px-6 py-5 space-y-3">
                {phone && (
                  <a
                    href={`tel:${phone.replace(/[^+\d]/g, '')}`}
                    className="block font-display text-accent-ink text-lg font-semibold hover:underline underline-offset-4 transition-colors"
                  >
                    {phone}
                  </a>
                )}
                {email && (
                  <a
                    href={`mailto:${email}`}
                    className="block text-sm text-ink/85 hover:text-accent-ink transition-colors"
                  >
                    {email}
                  </a>
                )}
                {hours && <p className="text-sm text-muted">{hours}</p>}
                {social.length > 0 && (
                  <div className="flex items-center gap-2 pt-2">
                    {social.map((s) => (
                      <a
                        key={s.url}
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={s.label ?? s.platform}
                        className="grid place-items-center h-9 w-9 rounded-full border border-border text-muted hover:text-accent hover:border-accent transition-colors"
                      >
                        <SocialIcon platform={s.platform} />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}

function IconBurger() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 fill-none stroke-current stroke-2" aria-hidden>
      <line x1="3" y1="6" x2="21" y2="6" />
      <line x1="3" y1="12" x2="21" y2="12" />
      <line x1="3" y1="18" x2="21" y2="18" />
    </svg>
  );
}

function IconX() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 fill-none stroke-current stroke-2" aria-hidden>
      <line x1="5" y1="5" x2="19" y2="19" />
      <line x1="19" y1="5" x2="5" y2="19" />
    </svg>
  );
}

function IconChevronDown({ rotated }: { readonly rotated: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={[
        'h-4 w-4 shrink-0 fill-none stroke-current stroke-[1.75] transition-transform duration-200',
        rotated ? 'rotate-180' : '',
      ].join(' ')}
      aria-hidden
    >
      <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
