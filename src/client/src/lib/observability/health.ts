import os from 'node:os';

import type {
  CmsHealthReport,
  ComponentHealthReport,
  HealthCheckResult,
  OverallHealthStatus,
} from 'contracts';

import { CMS_URL } from '../cms-url';

/**
 * Покомпонентная проверка здоровья `client` (`/api/health`, ADR-009).
 *
 * @remarks
 * Вынесена в `lib/` (R11) для проверки без сети. Каждый чек ограничен 1000ms.
 * Поля `sha`, `fullSha`, `builtAt`, `color`, `hostname`, `now`, `ok` сохранены
 * для полной R10-совместимости с `deploy.sh`, `deploy.yml` и Docker healthcheck.
 */

export const HEALTH_CHECK_TIMEOUT_MS = 1_000;

export interface ClientHealthDeps {
  readonly cmsUrl?: string | undefined;
  readonly env?: Readonly<Record<string, string | undefined>> | undefined;
  readonly hostname?: string | undefined;
  readonly fetchImpl?: typeof fetch | undefined;
  readonly timeoutMs?: number | undefined;
  readonly now?: (() => number) | undefined;
}

function classifyOverall(
  components: Readonly<Record<string, HealthCheckResult>>,
): OverallHealthStatus {
  const critical = ['cms', 'sqlite'];
  for (const key of critical) {
    const check = components[key];
    if (check && check.status !== 'ok' && check.status !== 'disabled') {
      return 'degraded';
    }
  }
  for (const check of Object.values(components)) {
    if (check.status !== 'ok' && check.status !== 'disabled') {
      return 'degraded';
    }
  }
  return 'ok';
}

export async function collectClientHealth(deps?: ClientHealthDeps): Promise<ComponentHealthReport> {
  const env = deps?.env ?? process.env;
  const nowFn = deps?.now ?? (() => Date.now());
  const timeoutMs = deps?.timeoutMs ?? HEALTH_CHECK_TIMEOUT_MS;
  const fetchFn = deps?.fetchImpl ?? globalThis.fetch;
  const cmsUrl = deps?.cmsUrl ?? CMS_URL;

  const components: Record<string, HealthCheckResult> = {};
  const cmsStart = nowFn();

  if (!cmsUrl) {
    components['cms'] = { status: 'disabled', durationMs: 0 };
  } else {
    try {
      const res = await fetchFn(`${cmsUrl}/api/health`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
      });
      const cmsDuration = Math.max(0, Math.round(nowFn() - cmsStart));
      if (!res.ok) {
        components['cms'] = { status: `down: http ${res.status}`, durationMs: cmsDuration };
      } else {
        components['cms'] = { status: 'ok', durationMs: cmsDuration };
        const body = (await res.json().catch(() => null)) as Partial<CmsHealthReport> | null;
        if (body?.components && typeof body.components === 'object') {
          for (const [name, check] of Object.entries(body.components)) {
            if (check && typeof check.status === 'string') {
              components[name] = {
                status: check.status,
                durationMs: typeof check.durationMs === 'number' ? check.durationMs : 0,
              };
            }
          }
        }
      }
    } catch (err) {
      const cmsDuration = Math.max(0, Math.round(nowFn() - cmsStart));
      const isTimeout =
        err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      components['cms'] = {
        status: isTimeout
          ? 'timeout'
          : `down: ${err instanceof Error ? err.message.slice(0, 80) : 'unreachable'}`,
        durationMs: cmsDuration,
      };
    }
  }

  const status = classifyOverall(components);
  const fullSha = env['BUILD_SHA'] ?? 'unknown';

  return {
    ok: true,
    status,
    sha: fullSha.slice(0, 7),
    fullSha,
    builtAt: env['BUILD_TIME'] ?? 'unknown',
    color: env['COLOR'] ?? 'unknown',
    hostname: deps?.hostname ?? os.hostname(),
    now: new Date(nowFn()).toISOString(),
    components,
  };
}
