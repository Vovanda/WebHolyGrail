import type { Instrumentation } from 'next';

/**
 * Серверная инструментация Next.js 15 (`client-ssr`, ADR-009).
 *
 * @remarks
 * Перехватывает все необработанные серверные исключения SSR / Route Handlers /
 * Server Actions через `onRequestError` и пишет их в структурированный поток
 * `client-ssr` с `correlation_id` из `x-request-id`.
 */

export async function register(): Promise<void> {
  if (process.env['NEXT_RUNTIME'] !== 'nodejs') return;
  const { flushServerLoggers, ssrLogger } = await import('./lib/observability/server-logger');
  ssrLogger.info('server_boot', 'Next.js client server instrumentation registered');

  const onStop = () => {
    flushServerLoggers();
  };
  process.once('SIGTERM', onStop);
  process.once('SIGINT', onStop);
}

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env['NEXT_RUNTIME'] !== 'nodejs') return;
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
};
