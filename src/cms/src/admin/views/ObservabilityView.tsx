import { DefaultTemplate } from '@payloadcms/next/templates';
import { Gutter } from '@payloadcms/ui';
import type { AdminViewServerProps } from 'payload';

import { isAdmin, isEditor } from '../../lib/access/editors';
import { ObservabilityDashboardClient } from './ObservabilityDashboardClient';

/**
 * Экран «Наблюдаемость и аналитика» (`/admin/observability`, ADR-009).
 *
 * @remarks
 * Встраивается в штатный `DefaultTemplate` Payload (боковое меню + верхняя шапка
 * без опоры на внутренние классы) и проверяет права редактора на сервере.
 */
export function ObservabilityView({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const user = initPageResult.req.user;

  return (
    <DefaultTemplate
      i18n={initPageResult.req.i18n}
      {...(initPageResult.locale ? { locale: initPageResult.locale } : {})}
      {...(params ? { params } : {})}
      payload={initPageResult.req.payload}
      permissions={initPageResult.permissions}
      req={initPageResult.req}
      {...(searchParams ? { searchParams } : {})}
      {...(user ? { user } : {})}
      visibleEntities={initPageResult.visibleEntities}
    >
      <Gutter>
        {isEditor(user) ? (
          <ObservabilityDashboardClient isAdmin={isAdmin(user)} />
        ) : (
          <div style={{ padding: '32px 0' }}>
            <h1>Доступ закрыт</h1>
            <p style={{ opacity: 0.75 }}>
              Войдите под учётной записью редактора или администратора, чтобы просматривать
              телеметрию и логи сайта.
            </p>
          </div>
        )}
      </Gutter>
    </DefaultTemplate>
  );
}
