export interface MenuItemRowData {
  readonly kind?: 'link' | 'dynamic' | null;
  readonly label?: string | null;
  readonly href?: string | null;
  readonly sourceKey?: string | null;
  readonly prefix?: string | null;
  readonly collectionSlug?: string | null;
  readonly children?: ReadonlyArray<unknown> | null;
}

const SOURCE_LABELS: Readonly<Record<string, string>> = {
  'shop:sections': 'Категории магазина',
  'blog:threads': 'Серии блога',
  'blog:tags': 'Теги блога',
  'specialists:cities': 'Города специалистов',
};

function resolveDynamicSourceLabel(data: MenuItemRowData): string {
  const key = data.sourceKey?.trim() ?? '';
  if (key === 'pages:prefix') {
    const prefix = data.prefix?.trim();
    return prefix ? `Страницы: ${prefix}` : 'Страницы по пути';
  }
  if (key === 'collection') {
    const slug = data.collectionSlug?.trim();
    return slug ? `Коллекция: ${slug}` : 'Другая коллекция';
  }
  return SOURCE_LABELS[key] ?? 'Из раздела сайта';
}

/**
 * Форматирует заголовок строки пункта или подпункта меню в админке Payload.
 */
export function formatMenuItemRowLabel(
  data: MenuItemRowData | null | undefined,
  rowNumber?: number,
): string {
  const fallback = `Пункт ${String((rowNumber ?? 0) + 1).padStart(2, '0')}`;
  if (!data) return fallback;

  const label = data.label?.trim() ?? '';
  if (data.kind === 'dynamic') {
    const sourceText = resolveDynamicSourceLabel(data);
    return label ? `${label} — ${sourceText}` : sourceText;
  }

  const href = data.href?.trim() ?? '';
  const childCount = Array.isArray(data.children) ? data.children.length : 0;
  const suffix = childCount > 0 ? ` (${childCount})` : '';

  if (label && href) return `${label} — ${href}${suffix}`;
  if (label) return `${label}${suffix}`;
  if (href) return `${href}${suffix}`;
  return `${fallback}${suffix}`;
}
