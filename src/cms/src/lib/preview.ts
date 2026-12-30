const SITE_URL_KEYS = ['NEXT_PUBLIC_SITE_URL', 'SITE_URL'] as const;

function isUsableSiteUrl(value: string | undefined): value is string {
  const trimmed = value?.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.replace(/\.$/, '').toLowerCase();
    return Boolean(host) && host !== 'invalid' && !host.endsWith('.invalid');
  } catch {
    return false;
  }
}

/**
 * Адрес сайта без косой черты в конце.
 *
 * @remarks
 * Задаётся окружением в рантайме: чтение через переменную-ключ не даёт
 * сборщику Next.js заинлайнить build-заглушку `https://build.invalid` из Dockerfile.
 */
export function siteUrl(env: Record<string, string | undefined> = process.env): string {
  for (const key of SITE_URL_KEYS) {
    const candidate = env[key];
    if (isUsableSiteUrl(candidate)) return candidate.trim().replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

/**
 * Имя главной страницы.
 *
 * @remarks
 * В базе она лежит под этим именем, а у посетителя открывается корнем сайта.
 * Предпросмотр обязан вести именно туда: на `/home` страница показывается
 * с крошками и в остальном ведёт себя как внутренняя, и правка проверялась бы
 * не в том виде, в каком её увидят.
 */
const ROOT = 'home';

/**
 * Адрес страницы, на которой запись видна посетителю.
 *
 * @remarks
 * Нужен предпросмотру: владелец правит статью и хочет увидеть её страницей,
 * а не перечнем полей. Запись без имени в адресе получает `null`: своей
 * страницы у неё ещё нет.
 */
export function previewPath(prefix: string, slug: unknown): string | null {
  if (typeof slug !== 'string') return null;
  const clean = slug.replace(/^\/+|\/+$/g, '');
  if (!prefix && (!clean || clean === ROOT)) return `${siteUrl()}/`;
  if (!clean && prefix) return null;
  return `${siteUrl()}/${[prefix, clean].filter(Boolean).join('/')}`;
}
