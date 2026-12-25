/**
 * Чистые хелперы маршрута для контекстной боковой панели навигации (R11).
 */

/** Приводит путь к каноническому виду: всегда начинается с `/`, без query/hash и хвостового `/`. */
export function normalizeContextNavPath(raw: string | null | undefined): string {
  const cleaned = (raw ?? '').trim().slice(0, 500).split('?')[0]?.split('#')[0]?.trim();
  if (!cleaned || !cleaned.startsWith('/') || cleaned.startsWith('//')) return '/';
  if (cleaned === '/home') return '/';
  return cleaned.replace(/\/+$/, '') || '/';
}

/**
 * Маршруты со своими специализированными боковыми панелями (фильтры/каталог/плейлист).
 * На них контекстная панель шаблона всегда скрыта, поэтому при клиентском переходе
 * с обычной страницы она убирается мгновенно без ожидания сети.
 */
export function isSpecializedSidebarPath(raw: string | null | undefined): boolean {
  const path = normalizeContextNavPath(raw);
  return (
    path === '/shop' ||
    path.startsWith('/shop/') ||
    path === '/video' ||
    path.startsWith('/video/') ||
    path.startsWith('/channel/')
  );
}
