import type { Instrumentation } from 'next';

/**
 * Серверная инструментация Next.js 15 (`client-ssr`, ADR-009).
 *
 * @remarks
 * Dot-notation `process.env.NEXT_RUNTIME === 'nodejs'` обязателен, чтобы
 * Webpack DefinePlugin вырезал Node-ветку при сборке Edge-бандла.
 */

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { flushServerLoggers, ssrLogger } = await import('./lib/observability/server-logger');
    ssrLogger.info('server_boot', 'Next.js client server instrumentation registered');

    const onStop = () => {
      flushServerLoggers();
    };
    process.once('SIGTERM', onStop);
    process.once('SIGINT', onStop);
  }
}

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { resolveRequestId, ssrLogger } = await import('./lib/observability/server-logger');
    const correlationId = resolveRequestId(request.headers);

    ssrLogger
      .child({ module: 'next-ssr', component: context.routeType })
      .error(
        'ssr_unhandled_error',
        err instanceof Error ? err.message : 'Unhandled SSR request error',
        {
          correlation_id: correlationId,
          route: request.path,
          status: 500,
          error: err,
          meta: {
            method: request.method,
            routerKind: context.routerKind,
            routePath: context.routePath,
            routeType: context.routeType,
          },
        },
      );
  }
};
