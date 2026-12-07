import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context } from 'hono';

/**
 * Identifies a caller for rate limiting only. It is held in memory and never stored or logged.
 * X-Forwarded-For is trusted only when TRUST_PROXY is on (you run behind your own proxy).
 */
export function clientKey(c: Context, trustProxy: boolean): string {
  if (trustProxy) {
    const first = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
    if (first) return first;
  }
  try {
    return getConnInfo(c).remote.address ?? 'unknown';
  } catch {
    return 'unknown';
  }
}
