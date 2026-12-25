import type { Payload } from 'payload';

import {
  isSafeNavHref,
  siteNav,
  type NavItem,
  type SiteNavigationSettings,
  type SiteSettings,
} from 'contracts';

import { readToggles } from '../toggles/source';

export interface AdoptedMenuChild {
  readonly label: string;
  readonly href: string;
  readonly external: boolean;
}

export interface AdoptedMenuItem {
  readonly kind: 'link';
  readonly label: string;
  readonly href: string;
  readonly external: boolean;
  readonly children?: AdoptedMenuChild[];
}

export interface AdoptLegacyNavigationResult {
  readonly migrated: boolean;
  readonly menusCreated: number;
}

type LegacySiteSettings = Pick<SiteSettings, 'mainNav' | 'footerNav' | 'shop'> & {
  readonly navigationSlots?: SiteNavigationSettings | null;
};

/**
 * Переводит legacy-пункты `mainNav` / `footerNav` в формат коллекции `Menus`.
 *
 * @remarks
 * Отбрасывает пустые подписи, пустые и небезопасные ссылки (`isSafeNavHref`).
 */
export function mapLegacyNavToMenuItems(items: readonly NavItem[]): AdoptedMenuItem[] {
  const out: AdoptedMenuItem[] = [];

  for (const item of items) {
    const label = item?.label?.trim() ?? '';
    const href = item?.href?.trim() ?? '';
    if (!label || !href || !isSafeNavHref(href)) continue;

    const children: AdoptedMenuChild[] = [];
    for (const child of item.children ?? []) {
      const cLabel = child?.label?.trim() ?? '';
      const cHref = child?.href?.trim() ?? '';
      if (!cLabel || !cHref || !isSafeNavHref(cHref)) continue;
      children.push({
        label: cLabel,
        href: cHref,
        external: Boolean(child.external),
      });
    }

    out.push({
      kind: 'link',
      label,
      href,
      external: Boolean(item.external),
      ...(children.length > 0 ? { children } : {}),
    });
  }

  return out;
}

function hasAssignedSlot(slots: SiteNavigationSettings | null | undefined): boolean {
  return Boolean(slots?.headerMenu || slots?.drawerMenu || slots?.footerMenu);
}

/**
 * Однократно переносит legacy `SiteSettings.mainNav` / `footerNav` в коллекцию `Menus`
 * и привязывает их в `SiteSettings.navigationSlots`.
 *
 * @remarks
 * Старые колонки `mainNav` и `footerNav` в БД намеренно не очищаются (R10 и blue-green
 * совместимость для живых сайтов). Повторные запуски идемпотентны: если хотя бы один
 * слот уже назначен или в `menus` уже есть записи, перенос не выполняется.
 * Любые ошибки чтения/записи перехватываются, чтобы не ронять старт CMS.
 */
export async function adoptLegacyNavigation(
  payload: Payload,
): Promise<AdoptLegacyNavigationResult> {
  const warn = (msg: string, err?: unknown) => {
    const suffix = err instanceof Error ? `: ${err.message}` : err ? `: ${String(err)}` : '';
    payload.logger?.warn?.(`[adoptLegacyNavigation] ${msg}${suffix}`);
  };

  const settings = (await payload
    .findGlobal({
      slug: 'site-settings',
      depth: 0,
      overrideAccess: true,
    })
    .catch((err: unknown) => {
      warn('не удалось прочитать site-settings', err);
      return null;
    })) as LegacySiteSettings | null;

  if (!settings) return { migrated: false, menusCreated: 0 };
  if (hasAssignedSlot(settings.navigationSlots)) {
    return { migrated: false, menusCreated: 0 };
  }

  const existingMenus = await payload
    .find({
      collection: 'menus',
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    .catch((err: unknown) => {
      warn('не удалось проверить коллекцию menus', err);
      return null;
    });

  if (!existingMenus || existingMenus.docs.length > 0) {
    return { migrated: false, menusCreated: 0 };
  }

  const rawMain = Array.isArray(settings.mainNav) ? settings.mainNav : [];
  const rawFooter = Array.isArray(settings.footerNav) ? settings.footerNav : [];
  if (rawMain.length === 0 && rawFooter.length === 0) {
    return { migrated: false, menusCreated: 0 };
  }

  const safeMain = mapLegacyNavToMenuItems(rawMain);
  const footerItems = mapLegacyNavToMenuItems(rawFooter);
  if (safeMain.length === 0 && footerItems.length === 0) {
    return { migrated: false, menusCreated: 0 };
  }

  let toggles: Readonly<Record<string, boolean>>;
  try {
    // readToggles глотает ошибку БД и отдаёт {} (где shop считается включённым).
    // Проверяем доступность коллекции явно, чтобы при сбое отложить перенос.
    await payload.find({
      collection: 'feature-toggles',
      depth: 0,
      limit: 1,
      overrideAccess: true,
    });
    toggles = await readToggles(payload, { fresh: true });
  } catch (err: unknown) {
    warn('не удалось прочитать feature-toggles, перенос отложен', err);
    return { migrated: false, menusCreated: 0 };
  }

  const mainItems =
    safeMain.length > 0
      ? mapLegacyNavToMenuItems(
          siteNav({ mainNav: safeMain, toggles, shop: settings.shop ?? null }),
        )
      : [];
  if (mainItems.length === 0 && footerItems.length === 0) {
    return { migrated: false, menusCreated: 0 };
  }

  let mainMenuId: string | number | null = null;
  let footerMenuId: string | number | null = null;
  const createdIds: Array<string | number> = [];

  try {
    if (mainItems.length > 0) {
      const created = (await payload.create({
        collection: 'menus',
        data: {
          title: 'Основное меню',
          slug: 'main',
          items: mainItems,
        },
        overrideAccess: true,
      })) as { id: string | number };
      mainMenuId = created.id;
      createdIds.push(created.id);
    }

    if (footerItems.length > 0) {
      const created = (await payload.create({
        collection: 'menus',
        data: {
          title: 'Меню подвала',
          slug: 'footer',
          items: footerItems,
        },
        overrideAccess: true,
      })) as { id: string | number };
      footerMenuId = created.id;
      createdIds.push(created.id);
    }

    // Не назначаем меню подвала в шапку/drawer, если mainNav пуст.
    const headerMenu = mainMenuId;
    const footerMenu = footerMenuId ?? mainMenuId;

    await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        navigationSlots: {
          ...(settings.navigationSlots ?? {}),
          headerMenu,
          drawerMenu: headerMenu,
          footerMenu,
        },
      } as never,
      overrideAccess: true,
    });

    return { migrated: true, menusCreated: createdIds.length };
  } catch (err: unknown) {
    warn('ошибка переноса legacy-меню, откатываю созданные записи', err);
    for (const id of createdIds) {
      try {
        await payload.delete({
          collection: 'menus',
          id,
          overrideAccess: true,
        });
      } catch (deleteErr: unknown) {
        warn(`не удалось откатить меню ${String(id)}`, deleteErr);
      }
    }
    return { migrated: false, menusCreated: 0 };
  }
}
