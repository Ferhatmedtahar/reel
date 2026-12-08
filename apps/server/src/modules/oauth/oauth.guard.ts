import { clientKey } from '../../common/client-key.ts';
import { RateLimiter } from '../../common/rate-limiter.ts';
import { Config } from '../../config/config.ts';
import {
  defineProvider,
  NotFoundException,
  RateLimitException,
  type GuardFn,
} from '../../core/index.ts';

/** Registration, token and revoke calls per caller. A normal client needs a handful an hour. */
export const OAuthLimits = defineProvider('OAuthLimits', () => ({
  perIp: new RateLimiter(60, 15 * 60_000),
}));

export const OAuthRateLimitGuard = defineProvider<GuardFn>('OAuthRateLimitGuard', (inject) => {
  const { perIp } = inject(OAuthLimits);
  const config = inject(Config);
  return (ctx) => {
    const r = perIp.hit(clientKey(ctx.http, config.TRUST_PROXY));
    if (!r.allowed) throw new RateLimitException(r.retryAfterSeconds);
  };
});

/** MCP_ENABLED=false turns the whole AI surface off: `/mcp`, OAuth, discovery and token management answer 404. */
export const McpEnabledGuard = defineProvider<GuardFn>('McpEnabledGuard', (inject) => {
  const config = inject(Config);
  return () => {
    if (!config.MCP_ENABLED) throw new NotFoundException('Not found');
  };
});
