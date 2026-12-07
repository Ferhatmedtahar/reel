import type { ApiError } from '@app/shared';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { AppException, RateLimitException } from '../core/index.ts';
import type { Logger } from './logger.ts';

/** The only place that turns errors into HTTP responses. Pass to `app.onError`. */
export function createExceptionFilter(logger: Logger) {
  return (err: Error, c: Context): Response => {
    if (err instanceof AppException) {
      const body: ApiError = {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details === undefined ? {} : { details: err.details }),
        },
      };
      if (err instanceof RateLimitException) {
        c.header('Retry-After', String(err.retryAfterSeconds));
      }
      return c.json(body, err.status);
    }
    if (err instanceof HTTPException && err.status < 500) {
      const body: ApiError = {
        error: { code: err.status === 404 ? 'not_found' : 'bad_request', message: err.message },
      };
      return c.json(body, err.status);
    }
    // Unknown: log the cause, never leak it.
    logger.error({ err, path: c.req.path, method: c.req.method }, 'unhandled error');
    const body: ApiError = { error: { code: 'internal', message: 'Internal server error' } };
    return c.json(body, 500);
  };
}

export function notFoundHandler(c: Context): Response {
  const body: ApiError = { error: { code: 'not_found', message: 'Not found' } };
  return c.json(body, 404);
}
