import type { Instrumentation } from 'next';

/**
 * Серверная инструментация CMS Next.js 15 (`cms`, ADR-009).
 */

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { cmsLogger } = await import('./lib/observability/cms-logger');
    cmsLogger.info('cms_boot', 'Payload CMS server instrumentation registered');

    const onStop = () => {
      cmsLogger.flush();
    };
    process.once('SIGTERM', onStop);
    process.once('SIGINT', onStop);
  }
}

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { cmsLogger, resolveCmsRequestId } = await import('./lib/observability/cms-logger');
    const correlationId = resolveCmsRequestId(request.headers);

    cmsLogger
      .child({ module: 'cms-api', component: context.routeType })
      .error(
        'cms_unhandled_error',
        err instanceof Error ? err.message : 'Unhandled CMS request error',
        {
          correlation_id: correlationId,
          route: request.path,
          status: 500,
          error: err,
          meta: {
            method: request.method,
            routerKind: context.routerKind,
            routePath: context.routePath,
          },
        },
      );
  }
};
