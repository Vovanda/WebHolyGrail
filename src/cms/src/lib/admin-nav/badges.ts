import type { Payload } from 'payload';

import { isModuleEnabled } from 'contracts';

/** Счётчики непросмотренных/новых записей по slug коллекции (`orders`, `form-submissions`). */
export type NavBadgeCounts = Readonly<Record<string, number>>;

/** Форматирует число для бейджа в меню/карточке; `<= 0` скрывает бейдж. */
export function formatNavBadgeCount(count: number | undefined): string | null {
  if (typeof count !== 'number' || !Number.isFinite(count) || count <= 0) return null;
  const whole = Math.floor(count);
  if (whole <= 0) return null;
  return whole > 99 ? '99+' : String(whole);
}

/** Суммирует счётчики по списку slug'ов (например, для свёрнутой группы меню). */
export function sumGroupBadgeCounts(
  slugs: readonly string[],
  badges: NavBadgeCounts | undefined,
): number {
  if (!badges) return 0;
  let total = 0;
  for (const slug of slugs) {
    const val = badges[slug];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      total += Math.floor(val);
    }
  }
  return total;
}

export interface ReadInboxCountsInput {
  readonly payload: Pick<Payload, 'count'>;
  readonly toggles: Readonly<Record<string, boolean>>;
  readonly canReadOrders: boolean;
  readonly canReadFormSubmissions: boolean;
}

/**
 * Считает новые непринятые заказы (`orders`, `status = 'new'`) и новые
 * непросмотренные заявки (`form-submissions`, `status = 'new'`) параллельно.
 *
 * @remarks
 * Выключенные модули и недоступные коллекции не опрашиваются; ошибка таблицы
 * на ещё не мигрированном инстансе не ломает рендер админки.
 */
export async function readAdminInboxCounts({
  payload,
  toggles,
  canReadOrders,
  canReadFormSubmissions,
}: ReadInboxCountsInput): Promise<NavBadgeCounts> {
  const countOrders = canReadOrders && isModuleEnabled(toggles, 'shop');
  const countSubmissions = canReadFormSubmissions;

  const [ordersRes, submissionsRes] = await Promise.all([
    countOrders
      ? payload
          .count({
            collection: 'orders',
            overrideAccess: true,
            where: { status: { equals: 'new' } },
          })
          .catch(() => ({ totalDocs: 0 }))
      : Promise.resolve({ totalDocs: 0 }),
    countSubmissions
      ? payload
          .count({
            collection: 'form-submissions',
            overrideAccess: true,
            where: { status: { equals: 'new' } },
          })
          .catch(() => ({ totalDocs: 0 }))
      : Promise.resolve({ totalDocs: 0 }),
  ]);

  const counts: Record<string, number> = {};
  if (ordersRes.totalDocs > 0) counts['orders'] = ordersRes.totalDocs;
  if (submissionsRes.totalDocs > 0) counts['form-submissions'] = submissionsRes.totalDocs;
  return counts;
}
