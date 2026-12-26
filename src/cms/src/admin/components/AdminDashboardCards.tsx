import { getTranslation } from '@payloadcms/translations';
import { getGlobalData, getNavGroups, getVisibleEntities } from '@payloadcms/ui/shared';
import {
  EntityType,
  getAccessResults,
  type ClientUser,
  type PayloadRequest,
  type WidgetServerProps,
} from 'payload';
import { formatAdminURL } from 'payload/shared';

import { isModuleEnabled, MODULES, moduleToggleKey } from 'contracts';

import { NAV_ORDER_PREFERENCE } from '../../lib/admin-nav/arrange';
import { readAdminInboxCounts } from '../../lib/admin-nav/badges';
import { readToggles } from '../../lib/toggles/source';
import {
  AdminDashboardCardsClient,
  type DashboardCardEntity,
  type DashboardCardGroup,
} from './AdminDashboardCardsClient';

async function readNavOrder(req: PayloadRequest): Promise<string[]> {
  if (!req.user?.collection) return [];
  const found = await req.payload
    .find({
      collection: 'payload-preferences',
      depth: 0,
      limit: 1,
      pagination: false,
      req,
      where: {
        and: [
          { key: { equals: NAV_ORDER_PREFERENCE } },
          { 'user.relationTo': { equals: req.user.collection } },
          { 'user.value': { equals: req.user.id } },
        ],
      },
    })
    .catch(() => null);
  const value = found?.docs?.[0]?.value;
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

/**
 * Виджет дашборда `/admin`, упорядочивающий группы коллекций и глобалов
 * по пользовательскому порядку из `AdminNav` и «Модулей» (`whg-nav-order`).
 */
export async function AdminDashboardCards(props: WidgetServerProps) {
  const { req } = props;
  const { i18n, payload, user } = req;
  const { admin: adminRoute } = payload.config.routes;
  const { t } = i18n;

  const [permissions, globalData, order, toggles] = await Promise.all([
    getAccessResults({ req }),
    getGlobalData(req),
    readNavOrder(req),
    readToggles(payload, { fresh: true }),
  ]);
  const badges = await readAdminInboxCounts({
    payload,
    toggles,
    canReadOrders: Boolean(permissions?.collections?.['orders']?.read),
    canReadFormSubmissions: Boolean(permissions?.collections?.['form-submissions']?.read),
  });
  const visibleEntities = getVisibleEntities({ req });
  const navGroups = getNavGroups(permissions, visibleEntities, payload.config, i18n);

  const groups: DashboardCardGroup[] = navGroups.map(({ entities, label }) => ({
    label,
    entities: entities.map((entity): DashboardCardEntity => {
      const title = getTranslation(entity.label, i18n);
      const type = String(entity.type);
      if (entity.type === EntityType.collection) {
        const hasCreate = Boolean(permissions?.collections?.[entity.slug]?.create);
        return {
          slug: entity.slug,
          type,
          title,
          buttonAriaLabel: t('general:showAllLabel', { label: title }),
          href: formatAdminURL({ adminRoute, path: `/collections/${entity.slug}` }),
          createHREF: hasCreate
            ? formatAdminURL({ adminRoute, path: `/collections/${entity.slug}/create` })
            : undefined,
          createAriaLabel: hasCreate ? t('general:createNewLabel', { label: title }) : undefined,
        };
      }

      let lockedBy: ClientUser | undefined;
      const globalLockData = globalData.find((g) => g.slug === entity.slug);
      const editing = globalLockData?.data?._userEditing;
      if (globalLockData?.data?._isLocked && typeof editing === 'object' && editing !== null) {
        const lockDuration = globalLockData.lockDuration ?? 0;
        const lastEditedAt = new Date(globalLockData.data._lastEditedAt ?? 0).getTime();
        const stillLocked = Date.now() <= lastEditedAt + lockDuration * 1000;
        if (stillLocked && user?.id !== editing.id) {
          lockedBy = editing as ClientUser;
        }
      }

      return {
        slug: entity.slug,
        type,
        title,
        buttonAriaLabel: t('general:editLabel', { label: title }),
        href: formatAdminURL({ adminRoute, path: `/globals/${entity.slug}` }),
        lockedBy,
      };
    }),
  }));

  const settingsGroup = groups.find((g) => g.label === 'Настройки');
  if (settingsGroup) {
    settingsGroup.entities.push({
      slug: 'observability',
      type: 'view',
      title: 'Наблюдаемость',
      buttonAriaLabel: 'Открыть Наблюдаемость',
      href: formatAdminURL({ adminRoute, path: '/observability' }),
    });
  }

  const modules = Object.fromEntries(
    MODULES.map((module) => [moduleToggleKey(module.key), isModuleEnabled(toggles, module.key)]),
  );

  return (
    <AdminDashboardCardsClient groups={groups} modules={modules} order={order} badges={badges} />
  );
}
