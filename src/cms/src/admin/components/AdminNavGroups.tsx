'use client';

import { getTranslation } from '@payloadcms/translations';
import {
  BrowseByFolderButton,
  ChevronIcon,
  Link,
  useConfig,
  usePreferences,
  useTranslation,
} from '@payloadcms/ui';
import type { NavGroupType } from '@payloadcms/ui/shared';
import { usePathname } from 'next/navigation';
import type { NavPreferences } from 'payload';
import { formatAdminURL, PREFERENCE_KEYS } from 'payload/shared';
import { useState } from 'react';

import {
  formatNavBadgeCount,
  sumGroupBadgeCounts,
  type NavBadgeCounts,
} from '../../lib/admin-nav/badges';

/**
 * Группы меню админки: заголовок раскрывает пункты сразу, без анимации.
 *
 * @remarks
 * Штатная группа Payload раскрывается с анимацией высоты, и выключить её можно
 * только правилами по внутренним классам. Своя группа пишет раскрытие в ту же
 * настройку пользователя (`PREFERENCE_KEYS.NAV`), поэтому выбор, сделанный
 * в штатном меню, сохраняется. Вид - на токенах темы админки.
 */
export function AdminNavGroups({
  groups,
  navPreferences,
  badges,
}: {
  readonly groups: NavGroupType[];
  readonly navPreferences: NavPreferences;
  readonly badges?: NavBadgeCounts | undefined;
}) {
  const pathname = usePathname();
  const { config } = useConfig();
  const { i18n } = useTranslation();
  const adminRoute = config.routes.admin;
  const folders = config.folders && config.folders.browseByFolder;
  const folderURL = formatAdminURL({ adminRoute, path: config.admin.routes.browseByFolder });
  const observabilityURL = formatAdminURL({ adminRoute, path: '/observability' });
  const observabilityActive =
    pathname.startsWith(observabilityURL) &&
    ['/', undefined].includes(pathname[observabilityURL.length]);

  return (
    <>
      {folders && <BrowseByFolderButton active={pathname.startsWith(folderURL)} />}
      {groups.map((group) => {
        const groupBadge = formatNavBadgeCount(
          sumGroupBadgeCounts(
            group.entities.map((e) => e.slug),
            badges,
          ),
        );
        return (
          <AdminNavGroup
            key={group.label}
            label={group.label}
            initiallyOpen={navPreferences.groups?.[group.label]?.open ?? true}
            collapsedBadge={groupBadge}
          >
            {group.entities.map(({ slug, type, label }) => {
              const path: `/${string}` =
                type === 'collections' ? `/collections/${slug}` : `/globals/${slug}`;
              const href = formatAdminURL({ adminRoute, path });
              const active =
                pathname.startsWith(href) && ['/', undefined].includes(pathname[href.length]);
              const badge = formatNavBadgeCount(badges?.[slug]);
              const text = getTranslation(label, i18n);
              return (
                <Link
                  key={href}
                  href={href}
                  prefetch={false}
                  aria-current={active ? 'page' : undefined}
                  data-part="nav-link"
                  style={{
                    position: 'relative',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '.3rem 0 .3rem calc(var(--base, 20px) * 0.75)',
                    color: 'var(--theme-text)',
                    fontWeight: active ? 600 : 400,
                    textDecoration: 'none',
                  }}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      style={{
                        position: 'absolute',
                        left: 'calc(var(--base, 20px) * -1)',
                        top: '.3rem',
                        bottom: '.3rem',
                        width: 2,
                        background: 'var(--theme-text)',
                      }}
                    />
                  )}
                  <span>{text}</span>
                  {badge && (
                    <span
                      className="whg-nav-badge"
                      title={`${text}: новых ${badge}`}
                      aria-label={`Новых: ${badge}`}
                    >
                      {badge}
                    </span>
                  )}
                </Link>
              );
            })}
            {group.label === 'Настройки' && (
              <Link
                href={observabilityURL}
                prefetch={false}
                aria-current={observabilityActive ? 'page' : undefined}
                data-part="nav-link"
                style={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '.3rem 0 .3rem calc(var(--base, 20px) * 0.75)',
                  color: 'var(--theme-text)',
                  fontWeight: observabilityActive ? 600 : 400,
                  textDecoration: 'none',
                }}
              >
                {observabilityActive && (
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: 'calc(var(--base, 20px) * -1)',
                      top: '.3rem',
                      bottom: '.3rem',
                      width: 2,
                      background: 'var(--theme-text)',
                    }}
                  />
                )}
                <span>Наблюдаемость</span>
              </Link>
            )}
          </AdminNavGroup>
        );
      })}
    </>
  );
}

function AdminNavGroup({
  label,
  initiallyOpen,
  collapsedBadge,
  children,
}: {
  readonly label: string;
  readonly initiallyOpen: boolean;
  readonly collapsedBadge?: string | null;
  readonly children: React.ReactNode;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const { setPreference } = usePreferences();

  function toggle() {
    setOpen(!open);
    void setPreference(PREFERENCE_KEYS.NAV, { groups: { [label]: { open: !open } } }, true);
  }

  return (
    <div data-part="nav-group" style={{ width: '100%', marginBottom: '.75rem' }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={toggle}
        data-part="nav-group-toggle"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
          width: '100%',
          padding: '.3rem 0',
          border: 0,
          background: 'transparent',
          color: 'var(--theme-elevation-400)',
          cursor: 'pointer',
          font: 'inherit',
          textAlign: 'left',
        }}
      >
        <span>{label}</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {!open && collapsedBadge && (
            <span className="whg-nav-badge" aria-label={`Новых: ${collapsedBadge}`}>
              {collapsedBadge}
            </span>
          )}
          <ChevronIcon direction={open ? 'up' : 'down'} size="small" />
        </span>
      </button>
      {open && <div data-part="nav-group-items">{children}</div>}
    </div>
  );
}
