import { routePath } from 'hono/route';
import { AppException, defineProvider, type InterceptorFn } from '../core/index.ts';
import { LoggerProvider } from './logger.ts';
import { MetricsProvider } from './metrics.ts';

const TRACEPARENT = /^[\da-f]{2}-([\da-f]{32})-([\da-f]{16})-[\da-f]{2}$/;

/**
 * One structured line per request (method, route pattern, path, status, duration, trace and span id from
 * `traceparent`, so Loki lines join traces), plus the HTTP request metrics.
 */
export const LoggingInterceptor = defineProvider<InterceptorFn>('LoggingInterceptor', (inject) => {
  const logger = inject(LoggerProvider);
  const metrics = inject(MetricsProvider);
  return async (ctx, next) => {
    const started = performance.now();
    let status = 200;
    try {
      const result = await next();
      status =
        result instanceof Response
          ? result.status
          : result === undefined
            ? 204
            : ctx.http.res.status;
      return result;
    } catch (err) {
      status = err instanceof AppException ? err.status : 500;
      throw err;
    } finally {
      const seconds = (performance.now() - started) / 1000;
      // The pattern (`/api/sessions/:sessionId`), never the raw path: ids would explode the series.
      const route = routePath(ctx.http) || 'unmatched';
      const method = ctx.http.req.method;
      metrics.httpRequests.inc({ route, method, status: String(status) });
      metrics.httpDuration.observe(seconds, { route, method });
      const trace = TRACEPARENT.exec(ctx.http.req.header('traceparent') ?? '');
      // Scrapers and health probes hit every few seconds: their successes would bury the real lines.
      const quiet = status < 400 && (route.startsWith('/metrics') || route.startsWith('/health'));
      logger[quiet ? 'debug' : 'info'](
        {
          method,
          route,
          path: ctx.http.req.path,
          status,
          ms: Math.round(seconds * 1000),
          ...(trace ? { trace_id: trace[1], span_id: trace[2] } : {}),
        },
        'request',
      );
    }
  };
});
