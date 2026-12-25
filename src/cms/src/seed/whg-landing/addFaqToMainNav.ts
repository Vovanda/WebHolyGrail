import type { Payload } from 'payload';

type NavItem = { href: string; label: string; external?: boolean };
type MenuItemRecord = {
  id?: string | null;
  kind?: 'link' | 'dynamic' | null;
  href?: string | null;
  label?: string | null;
  external?: boolean | null;
  children?: Array<{
    id?: string | null;
    href: string;
    label: string;
    external?: boolean | null;
  }> | null;
  [key: string]: unknown;
};

const FAQ_NAV_ITEM: NavItem = { href: '/faq', label: 'FAQ', external: false };

function extractMenuId(value: unknown): string | number | null {
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (value && typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id;
    if (typeof id === 'string' || typeof id === 'number') return id;
  }
  return null;
}

export async function addFaqToMainNav(
  payload: Payload,
): Promise<{ added: boolean; total: number }> {
  const settings = (await payload.findGlobal({ slug: 'site-settings', depth: 0 })) as {
    mainNav?: Array<{
      href?: string | null;
      label?: string | null;
      external?: boolean | null;
    }> | null;
    navigationSlots?: { headerMenu?: unknown } | null;
  };

  // Сначала ищем назначенное меню в коллекции `menus` (или меню со slug='main').
  const assignedId = extractMenuId(settings.navigationSlots?.headerMenu);
  let targetMenu: { id: string | number; items?: MenuItemRecord[] | null } | null = null;
  if (assignedId !== null) {
    targetMenu = (await payload
      .findByID({ collection: 'menus', id: assignedId, depth: 0 })
      .catch(() => null)) as { id: string | number; items?: MenuItemRecord[] | null } | null;
  }
  if (!targetMenu) {
    const found = await payload.find({
      collection: 'menus',
      where: { slug: { equals: 'main' } },
      limit: 1,
      depth: 0,
    });
    targetMenu =
      (found.docs[0] as { id: string | number; items?: MenuItemRecord[] | null } | undefined) ??
      null;
  }

  if (targetMenu) {
    const items = Array.isArray(targetMenu.items) ? targetMenu.items : [];
    if (items.some((item) => item.href === FAQ_NAV_ITEM.href)) {
      return { added: false, total: items.length };
    }
    const next = [
      ...items,
      {
        kind: 'link' as const,
        href: FAQ_NAV_ITEM.href,
        label: FAQ_NAV_ITEM.label,
        external: false,
      },
    ];
    await payload.update({
      collection: 'menus',
      id: targetMenu.id,
      data: { items: next as never },
    });
    return { added: true, total: next.length };
  }

  // Fallback только если меню в коллекции `menus` ещё нет (R10).
  const nav: NavItem[] = (settings.mainNav ?? [])
    .filter(
      (item): item is { href: string; label: string; external?: boolean | null } =>
        typeof item.href === 'string' && typeof item.label === 'string',
    )
    .map((item) => ({
      href: item.href,
      label: item.label,
      external: item.external ?? false,
    }));

  if (nav.some((item) => item.href === FAQ_NAV_ITEM.href)) {
    return { added: false, total: nav.length };
  }

  const next = [...nav, FAQ_NAV_ITEM];
  await payload.updateGlobal({
    slug: 'site-settings',
    data: { mainNav: next },
  });
  return { added: true, total: next.length };
}
