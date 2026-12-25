export type AdminDensity = 'compact' | 'dense' | 'comfortable';

export const ADMIN_DENSITY_KEY = 'whg-admin-density';
export const ADMIN_DENSITY_EVENT = 'whg:density-change';
export const DEFAULT_ADMIN_DENSITY: AdminDensity = 'compact';

export const DENSITY_LABELS: Readonly<Record<AdminDensity, string>> = {
  compact: 'Компактно',
  dense: 'Плотно',
  comfortable: 'Штатный Payload',
};

export interface AdminStyleOption {
  readonly value: AdminDensity;
  readonly title: string;
  readonly recommended?: boolean;
  readonly description: string;
}

export const ADMIN_STYLE_OPTIONS: readonly AdminStyleOption[] = [
  {
    value: 'compact',
    title: 'Стиль WHG — компактно',
    recommended: true,
    description:
      'Компактнее и удобнее: поля в две колонки, свёрнутые массивы и тексты в модалках, меньше прокрутки.',
  },
  {
    value: 'dense',
    title: 'Стиль WHG — плотно',
    description: 'Максимально плотная раскладка WHG для больших страниц с десятками блоков.',
  },
  {
    value: 'comfortable',
    title: 'Штатный Payload',
    description: 'Стандартный вертикальный вид Payload CMS без уплотнения и свёрнутых полей.',
  },
];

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

/** Читает сохранённый стиль админки из localStorage (безопасно для SSR/приватного режима). */
export function readStoredAdminDensity(): AdminDensity {
  if (typeof window === 'undefined') return DEFAULT_ADMIN_DENSITY;
  try {
    return parseAdminDensity(window.localStorage.getItem(ADMIN_DENSITY_KEY));
  } catch {
    return DEFAULT_ADMIN_DENSITY;
  }
}

/** Применяет стиль админки на <html>, уведомляет подписчиков и опционально сохраняет в localStorage. */
export function applyAdminDensity(
  mode: AdminDensity,
  options?: { readonly persist?: boolean },
): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  document.documentElement.dataset['whgDensity'] = mode;
  window.dispatchEvent(new CustomEvent<AdminDensity>(ADMIN_DENSITY_EVENT, { detail: mode }));
  if (options?.persist !== false) {
    try {
      window.localStorage.setItem(ADMIN_DENSITY_KEY, mode);
    } catch {
      // Без localStorage выбор действует до перезагрузки.
    }
  }
}
