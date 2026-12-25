export type AdminDensity = 'compact' | 'dense' | 'comfortable';

export const ADMIN_DENSITY_KEY = 'whg-admin-density';
export const ADMIN_DENSITY_EVENT = 'whg:density-change';
export const DEFAULT_ADMIN_DENSITY: AdminDensity = 'compact';

export const DENSITY_LABELS: Readonly<Record<AdminDensity, string>> = {
  compact: 'Компактно',
  dense: 'Плотно',
  comfortable: 'Штатный Payload',
};

const ORDER: readonly AdminDensity[] = ['compact', 'dense', 'comfortable'];

/** Разбирает сохранённое значение плотности админки; неизвестное откатывает на компактное. */
export function parseAdminDensity(raw: string | null | undefined): AdminDensity {
  if (raw === 'compact' || raw === 'dense' || raw === 'comfortable') return raw;
  return DEFAULT_ADMIN_DENSITY;
}

/** Следующий режим плотности по кругу: компактно -> плотно -> просторно -> компактно. */
export function nextAdminDensity(current: AdminDensity): AdminDensity {
  const idx = ORDER.indexOf(current);
  return ORDER[(idx + 1) % ORDER.length] ?? DEFAULT_ADMIN_DENSITY;
}
