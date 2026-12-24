/**
 * Защита универсального декларативного источника меню от доступа к закрытым коллекциям.
 */

export const PRIVATE_COLLECTIONS: ReadonlySet<string> = new Set([
  'users',
  'form-submissions',
  'orders',
  'invoices',
  'media-accesses',
  'media-access-rights',
  'media-access-codes',
  'media-access-links',
  'key-usage',
  'feature-toggles',
  'engine-notices',
  'search-misses',
  'comments',
  'media',
  'playlists',
  'reusable-blocks',
  'menus',
  'payload-jobs',
  'payload-preferences',
  'payload-migrations',
]);

/**
 * Разрешено ли читать коллекцию из декларативного источника `Menus`.
 *
 * @remarks
 * Коллекция должна существовать среди зарегистрированных в Payload и не
 * входить в чёрный список закрытых/служебных коллекций (`PRIVATE_COLLECTIONS` и `payload-*`).
 */
export function isPublicCollection(
  slug: string | null | undefined,
  registeredSlugs: ReadonlySet<string>,
): boolean {
  const clean = slug?.trim();
  if (!clean) return false;
  if (clean.startsWith('payload-')) return false;
  if (PRIVATE_COLLECTIONS.has(clean)) return false;
  return registeredSlugs.has(clean);
}
