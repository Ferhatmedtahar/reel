import { RateLimiter } from '../../common/rate-limiter.ts';
import { defineProvider } from '../../core/index.ts';

/** 120 MCP calls a minute per token: plenty for an agent, a ceiling for a runaway loop. */
export const McpLimits = defineProvider('McpLimits', () => ({
  perToken: new RateLimiter(120, 60_000),
}));
