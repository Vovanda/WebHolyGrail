import type { TaskConfig } from 'payload';

import { INSTANCE_PING_KEY } from 'contracts';

import {
  computeWeeklyPingCron,
  DEFAULT_INSTANCE_PING_ENDPOINT,
  extractPingDomain,
  filterNoticesForVersion,
  type InstancePingResponse,
} from '../lib/instance-ping';

/**
 * Еженедельный ping инстанса на витрину движка (только домен и версия).
 *
 * @remarks
 * Управляется системным флагом `telemetry.instancePing` (по умолчанию включён,
 * отключается в 1 клик в «Настройки -> Переключатели»). Без имени студии и ПДн.
 * В ответе принимает опциональный список `notices[]` и отбирает подходящие для
 * текущей версии (включая уведомления для всех версий `*`).
 */
export const InstancePingTask: TaskConfig<'instance-ping'> = {
  slug: 'instance-ping',
  retries: 0,
  inputSchema: [],
  outputSchema: [
    { name: 'sent', type: 'checkbox' },
    { name: 'noticeCount', type: 'number' },
  ],
  // Детерминированный слот недели по хэшу домена (чтобы инстансы не стучались разом).
  schedule: [
    {
      cron: computeWeeklyPingCron(
        extractPingDomain(process.env['NEXT_PUBLIC_SITE_URL'] ?? process.env['SITE_URL']),
      ),
      queue: 'default',
    },
  ],
  handler: async ({ req }) => {
    const toggle = await req.payload
      .find({
        collection: 'feature-toggles',
        depth: 0,
        limit: 1,
        where: { key: { equals: INSTANCE_PING_KEY } },
        overrideAccess: true,
      })
      .catch(() => null);

    const doc = toggle?.docs?.[0] as { production?: boolean; enabled?: boolean } | undefined;
    const enabled = doc?.production ?? doc?.enabled ?? true;
    if (!enabled) {
      return { output: { sent: false, noticeCount: 0 } };
    }

    const siteUrl = process.env['NEXT_PUBLIC_SITE_URL'] ?? process.env['SITE_URL'];
    const domain = extractPingDomain(siteUrl);
    if (!domain) {
      return { output: { sent: false, noticeCount: 0 } };
    }

    const version = process.env['NEXT_PUBLIC_WHG_VERSION'] ?? '0.0.0';
    const endpoint = process.env['WHG_PING_ENDPOINT'] ?? DEFAULT_INSTANCE_PING_ENDPOINT;

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ domain, version }),
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        req.payload.logger.warn(`[task:instance-ping] ответ ${response.status} от ${endpoint}`);
        return { output: { sent: false, noticeCount: 0 } };
      }

      const data = (await response.json().catch(() => null)) as InstancePingResponse | null;
      const relevant = filterNoticesForVersion(data?.notices, version);
      let saved = 0;

      for (const notice of relevant) {
        const noticeId = notice.id?.trim();
        if (!noticeId) continue;

        const existing = await req.payload
          .find({
            collection: 'engine-notices',
            depth: 0,
            limit: 1,
            where: { noticeId: { equals: noticeId } },
            overrideAccess: true,
          })
          .catch(() => null);

        if (existing?.docs?.length) continue;

        const created = await req.payload
          .create({
            collection: 'engine-notices',
            data: {
              noticeId,
              title: notice.title,
              body: notice.body,
              severity: notice.severity,
              targetVersion: notice.targetVersion,
              url: notice.url ?? null,
              read: false,
              receivedAt: new Date().toISOString(),
            },
            overrideAccess: true,
          })
          .catch(() => null);

        if (created) saved += 1;
      }

      if (saved > 0) {
        req.payload.logger.info(
          `[task:instance-ping] сохранено новых уведомлений для версии ${version}: ${saved}`,
        );
      }

      return { output: { sent: true, noticeCount: saved } };
    } catch (error) {
      req.payload.logger.warn(
        `[task:instance-ping] не удалось отправить ping: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { output: { sent: false, noticeCount: 0 } };
    }
  },
};
