'use client';

import { Button, Card, Locked } from '@payloadcms/ui';
import type { ClientUser } from 'payload';

import { isModuleEnabled, type ModuleKey } from 'contracts';

import { arrangeNav, type NavEntity, type NavGroup } from '../../lib/admin-nav/arrange';
import { formatNavBadgeCount, type NavBadgeCounts } from '../../lib/admin-nav/badges';
import { useNavState } from '../navState';

export interface DashboardCardEntity extends NavEntity {
  readonly title: string;
  readonly href: string;
  readonly buttonAriaLabel: string;
  readonly createHREF?: string | undefined;
  readonly createAriaLabel?: string | undefined;
  readonly lockedBy?: ClientUser | undefined;
}

export type DashboardCardGroup = NavGroup<DashboardCardEntity>;

const baseClass = 'collections';

/**
 * Карточки коллекций и глобалов на дашборде `/admin` в порядке `AdminNav`.
 *
 * @remarks
 * Использует тот же `arrangeNav` и подписку `useNavState`, что и боковое меню:
 * порядок групп и карточек внутри них совпадает с «Модулями» и `AdminNav`
 * сразу при SSR, при клиентских переходах и после перезагрузки.
 */
export function AdminDashboardCardsClient({
  groups,
  modules,
  order,
  badges,
}: {
  readonly groups: readonly DashboardCardGroup[];
  readonly modules: Readonly<Record<string, boolean>>;
  readonly order: readonly string[];
  readonly badges?: NavBadgeCounts | undefined;
}) {
  const local = useNavState();
  const isOn = (key: ModuleKey) => local.modules[key] ?? isModuleEnabled(modules, key);
  const arranged = arrangeNav(groups, local.order ?? order, isOn);

  return (
    <div className={baseClass}>
      <div className={`${baseClass}__wrap`}>
        {arranged.length === 0 ? (
          <p>Нет доступных разделов.</p>
        ) : (
          arranged.map(({ entities, label }) => (
            <div className={`${baseClass}__group`} key={label}>
              <h2 className={`${baseClass}__label`}>{label}</h2>
              <ul className={`${baseClass}__card-list`}>
                {entities.map((entity) => {
                  const badge = formatNavBadgeCount(badges?.[entity.slug]);
                  const actionControl = entity.lockedBy ? (
                    <Locked className={`${baseClass}__locked`} user={entity.lockedBy} />
                  ) : entity.createHREF ? (
                    <Button
                      aria-label={entity.createAriaLabel ?? entity.title}
                      buttonStyle="icon-label"
                      el="link"
                      icon="plus"
                      iconStyle="with-border"
                      round
                      to={entity.createHREF}
                    />
                  ) : null;
                  const actions =
                    badge || actionControl ? (
                      <span className="whg-card-actions">
                        {badge && (
                          <span
                            className="whg-card-badge"
                            title={`${entity.title}: новых ${badge}`}
                            aria-label={`Новых: ${badge}`}
                          >
                            {badge}
                          </span>
                        )}
                        {actionControl}
                      </span>
                    ) : undefined;
                  return (
                    <li key={`${entity.type}:${entity.slug}`}>
                      <Card
                        actions={actions}
                        buttonAriaLabel={entity.buttonAriaLabel}
                        href={entity.href}
                        id={`card-${entity.slug}`}
                        title={entity.title}
                        titleAs="h3"
                      />
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
