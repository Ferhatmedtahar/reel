import { defineProvider, type InterceptorFn } from '../core/index.ts';
import { LoggerProvider } from './logger.ts';

/** One structured line per request: method, path, duration. Status is logged by the exception filter on failure. */
export const LoggingInterceptor = defineProvider<InterceptorFn>('LoggingInterceptor', (inject) => {
  const logger = inject(LoggerProvider);
  return async (ctx, next) => {
    const started = performance.now();
    try {
      return await next();
    } finally {
      logger.info(
        {
          method: ctx.http.req.method,
          path: ctx.http.req.path,
          ms: Math.round(performance.now() - started),
        },
        'request',
      );
    }
  };
});
