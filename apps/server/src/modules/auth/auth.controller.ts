import { loginBodySchema } from '@app/shared';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { clientKey } from '../../common/client-key.ts';
import { defineController } from '../../core/index.ts';
import {
  AuthGuard,
  CsrfGuard,
  currentAdmin,
  LoginLimiter,
  LoginRateLimitGuard,
} from './auth.guard.ts';
import { AuthService, SESSION_COOKIE } from './auth.service.ts';

export const AuthController = defineController(
  '/api/auth',
  { guards: [CsrfGuard] },
  ({ inject, route }) => {
    const auth = inject(AuthService);
    const limiter = inject(LoginLimiter);

    return [
      route.post(
        '/login',
        async ({ http, body }) => {
          const session = await auth.login(body.password);
          limiter.reset(clientKey(http, auth.trustProxy));
          setCookie(http, SESSION_COOKIE, session.token, {
            httpOnly: true,
            sameSite: 'Lax',
            secure: auth.isSecureCookie,
            path: '/',
            maxAge: session.maxAgeSeconds,
          });
          return session.admin;
        },
        { schemas: { body: loginBodySchema }, guards: [LoginRateLimitGuard] },
      ),
      route.post(
        '/logout',
        ({ http }) => {
          const token = getCookie(http, SESSION_COOKIE);
          if (token) auth.logout(token);
          deleteCookie(http, SESSION_COOKIE, { path: '/' });
        },
        { guards: [AuthGuard] },
      ),
      route.get('/me', ({ http }) => currentAdmin(http), { guards: [AuthGuard] }),
    ];
  },
);
