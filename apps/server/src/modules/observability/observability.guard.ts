import { createHash, timingSafeEqual } from 'node:crypto';
import { RateLimiter } from '../../common/rate-limiter.ts';
import { clientKey } from '../../common/client-key.ts';
import { Config } from '../../config/config.ts';
import {
  defineProvider,
  NotFoundException,
  RateLimitException,
  UnauthorizedException,
  type GuardFn,
} from '../../core/index.ts';

const digest = (s: string) => createHash('sha256').update(s).digest();

/** Wrong-token attempts per caller: a scraper never fails, a guesser does. */
export const MetricsLimits = defineProvider('MetricsLimits', () => ({
  failures: new RateLimiter(30, 15 * 60_000),
}));

/**
 * `/metrics` is off (404) until METRICS_TOKEN is set, then needs `Authorization: Bearer <token>`. The token is
 * compared as fixed-length digests in constant time, so neither its length nor its prefix leaks.
 */
export const MetricsTokenGuard = defineProvider<GuardFn>('MetricsTokenGuard', (inject) => {
  const config = inject(Config);
  const { failures } = inject(MetricsLimits);
  const expected = config.METRICS_TOKEN ? digest(config.METRICS_TOKEN) : null;
  return ({ http }) => {
    if (!expected) throw new NotFoundException('Not found');
    const match = /^Bearer\s+(\S+)$/i.exec(http.req.header('authorization') ?? '');
    if (match && timingSafeEqual(digest(match[1]!), expected)) return;
    const r = failures.hit(clientKey(http, config.TRUST_PROXY));
    if (!r.allowed) throw new RateLimitException(r.retryAfterSeconds);
    http.header('WWW-Authenticate', 'Bearer realm="metrics"');
    throw new UnauthorizedException('A valid metrics token is required');
  };
});
