import type { AdminMe } from '@app/shared';
import { CSRF_HEADER, CSRF_VALUE } from '@app/shared';
import type { Context } from 'hono';
import { getCookie } from 'hono/cookie';
import { clientKey } from '../../common/client-key.ts';
import { RateLimiter } from '../../common/rate-limiter.ts';
import {
  defineProvider,
  ForbiddenException,
  RateLimitException,
  UnauthorizedException,
  type GuardFn,
} from '../../core/index.ts';
import { AuthService, SESSION_COOKIE } from './auth.service.ts';

type AdminContext = Context<{ Variables: { admin: AdminMe } }>;

/** Read the admin that AuthGuard attached to this request. Only call it on routes behind AuthGuard. */
export function currentAdmin(http: Context): AdminMe {
  const admin = (http as AdminContext).get('admin');
  if (!admin) throw new UnauthorizedException();
  return admin;
}

export const AuthGuard = defineProvider<GuardFn>('AuthGuard', (inject) => {
  const auth = inject(AuthService);
  return (ctx) => {
    const token = getCookie(ctx.http, SESSION_COOKIE);
    const admin = token ? auth.authenticate(token) : null;
    if (!admin) throw new UnauthorizedException();
    (ctx.http as AdminContext).set('admin', admin);
  };
});

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Every mutating request must carry the custom header. Browsers will not add it to a cross-site form. */
export const CsrfGuard = defineProvider<GuardFn>('CsrfGuard', () => (ctx) => {
  if (SAFE_METHODS.has(ctx.http.req.method)) return;
  if (ctx.http.req.header(CSRF_HEADER) !== CSRF_VALUE) {
    throw new ForbiddenException('Missing CSRF header');
  }
});

/** 10 login attempts per 15 minutes per caller. A successful login clears the counter. */
export const LoginLimiter = defineProvider('LoginLimiter', () => new RateLimiter(10, 15 * 60_000));

export const LoginRateLimitGuard = defineProvider<GuardFn>('LoginRateLimitGuard', (inject) => {
  const limiter = inject(LoginLimiter);
  const auth = inject(AuthService);
  return (ctx) => {
    const result = limiter.hit(clientKey(ctx.http, auth.trustProxy));
    if (!result.allowed) throw new RateLimitException(result.retryAfterSeconds);
  };
});
