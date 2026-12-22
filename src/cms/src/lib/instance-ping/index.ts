export const DEFAULT_INSTANCE_PING_ENDPOINT = 'https://whg.sawking.tech/api/instance-ping';

/**
 * Вычисляет детерминированный еженедельный cron-слот по хэшу домена.
 *
 * @remarks
 * Размазывает запросы всех инстансов по всем 168 часам (10 080 минутам) недели,
 * чтобы сайты не стучались одновременно в одну секунду.
 */
export function computeWeeklyPingCron(domain?: string | null): string {
  const key = domain?.trim().toLowerCase();
  if (!key) return '17 5 * * 1';

  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const unsigned = hash >>> 0;
  const totalMinutes = unsigned % (7 * 24 * 60);
  const dayOfWeek = Math.floor(totalMinutes / (24 * 60));
  const rem = totalMinutes % (24 * 60);
  const hour = Math.floor(rem / 60);
  const minute = rem % 60;
  return `${minute} ${hour} * * ${dayOfWeek}`;
}

export interface InstancePingPayload {
  readonly domain: string;
  readonly version: string;
}

export interface InstanceNotice {
  readonly id: string;
  /** Правило выбора версий: `*` (все), точная (`0.7.0`), префикс (`0.7.x`) или диапазон (`<=0.7.0`, `<0.8.0`, `>=0.6.0`, `>0.5.0`). */
  readonly targetVersion: string;
  readonly severity: 'info' | 'warning' | 'critical';
  readonly title: string;
  readonly body: string;
  readonly url?: string;
}

export interface InstancePingResponse {
  readonly ok?: boolean;
  readonly notices?: readonly InstanceNotice[];
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1']);

/**
 * Достаёт публичный домен из URL сайта.
 *
 * @remarks
 * Для локальных и тестовых адресов (`localhost`, `127.0.0.1`, `.local`, `.invalid`)
 * возвращает `null`, чтобы dev и CI не слали шум в статистику.
 */
export function extractPingDomain(siteUrl?: string | null): string | null {
  const raw = siteUrl?.trim();
  if (!raw) return null;
  try {
    const host = new URL(raw).hostname.toLowerCase();
    if (!host || LOCAL_HOSTS.has(host)) return null;
    if (host.endsWith('.local') || host.endsWith('.invalid') || host.endsWith('.localhost')) {
      return null;
    }
    return host;
  } catch {
    return null;
  }
}

function parseSemver(value: string): readonly [number, number, number] | null {
  const match = value
    .trim()
    .replace(/^v/i, '')
    .match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareSemver(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): number {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i]! - b[i]!;
  }
  return 0;
}

/**
 * Проверяет, подходит ли уведомление для указанной версии инстанса.
 */
export function matchesNoticeVersion(instanceVersion: string, targetVersion: string): boolean {
  const rule = targetVersion.trim();
  if (!rule || rule === '*' || rule.toLowerCase() === 'all') return true;

  const current = parseSemver(instanceVersion);
  if (!current) return false;

  const rangeMatch = rule.match(/^(<=|>=|<|>)\s*(.+)$/);
  if (rangeMatch) {
    const op = rangeMatch[1]!;
    const bound = parseSemver(rangeMatch[2]!);
    if (!bound) return false;
    const cmp = compareSemver(current, bound);
    if (op === '<=') return cmp <= 0;
    if (op === '>=') return cmp >= 0;
    if (op === '<') return cmp < 0;
    return cmp > 0;
  }

  const wildcardMatch = rule.replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(x|\*)$/i);
  if (wildcardMatch) {
    return current[0] === Number(wildcardMatch[1]) && current[1] === Number(wildcardMatch[2]);
  }

  const exact = parseSemver(rule);
  if (!exact) return false;
  return compareSemver(current, exact) === 0;
}

/**
 * Оставляет только уведомления, подходящие для текущей версии инстанса
 * (включая уведомления для всех версий `*`).
 */
export function filterNoticesForVersion(
  notices: readonly InstanceNotice[] | undefined,
  instanceVersion: string,
): readonly InstanceNotice[] {
  if (!notices?.length) return [];
  return notices.filter((notice) => matchesNoticeVersion(instanceVersion, notice.targetVersion));
}
