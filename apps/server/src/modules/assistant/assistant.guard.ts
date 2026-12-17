import { ASSISTANT_RATE_PER_MINUTE } from '@app/shared';
import { RateLimiter } from '../../common/rate-limiter.ts';
import { defineProvider, RateLimitException, type GuardFn } from '../../core/index.ts';
import { currentAdmin } from '../auth/auth.guard.ts';
import { AssistantService } from './assistant.service.ts';

/** 5 messages a minute per admin. In memory, like the login limit: a restart resets it. */
export const AssistantLimits = defineProvider('AssistantLimits', () => ({
  perAdmin: new RateLimiter(ASSISTANT_RATE_PER_MINUTE, 60_000),
}));

/** 409 before the body is read when the assistant is off, has no key or no models. Runs after AuthGuard. */
export const AssistantReadyGuard = defineProvider<GuardFn>('AssistantReadyGuard', (inject) => {
  const assistant = inject(AssistantService);
  return () => assistant.requireReady();
});

/** Counts every send attempt, valid or not, so a broken client cannot hammer the model or the body parser. */
export const AssistantRateGuard = defineProvider<GuardFn>('AssistantRateGuard', (inject) => {
  const { perAdmin } = inject(AssistantLimits);
  return (ctx) => {
    const result = perAdmin.hit(currentAdmin(ctx.http).id);
    if (!result.allowed) throw new RateLimitException(result.retryAfterSeconds);
  };
});
