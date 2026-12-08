import {
  auditQuerySchema,
  authorizeParamsSchema,
  consentBodySchema,
  createTokenBodySchema,
  denyBodySchema,
  idParamSchema,
  type RedirectTo,
} from '@app/shared';
import { BadRequestException, defineController } from '../../core/index.ts';
import { AuthGuard, CsrfGuard, currentAdmin } from '../auth/auth.guard.ts';
import { McpEnabledGuard } from './oauth.guard.ts';
import { OAuthError } from './oauth-rules.ts';
import { OAuthService } from './oauth.service.ts';

const asBadRequest = <T>(run: () => T): T => {
  try {
    return run();
  } catch (e) {
    if (e instanceof OAuthError) throw new BadRequestException(e.description, { oauth: e.error });
    throw e;
  }
};

/** Dashboard API for AI access: the consent screen, personal tokens, connected clients and the audit log. */
export const AiAccessController = defineController(
  '/api',
  { guards: [McpEnabledGuard, AuthGuard, CsrfGuard] },
  ({ inject, route }) => {
    const oauth = inject(OAuthService);
    return [
      route.get(
        '/oauth/consent-info',
        ({ query }) => asBadRequest(() => oauth.consentInfo(query)),
        {
          schemas: { query: authorizeParamsSchema },
        },
      ),
      route.post(
        '/oauth/consent',
        ({ http, body }): RedirectTo =>
          asBadRequest(() => ({
            redirectTo: oauth.approve(currentAdmin(http), body.params, body.projectIds),
          })),
        { schemas: { body: consentBodySchema } },
      ),
      route.post(
        '/oauth/deny',
        ({ body }): RedirectTo => asBadRequest(() => ({ redirectTo: oauth.deny(body.params) })),
        { schemas: { body: denyBodySchema } },
      ),

      route.get('/ai/tokens', ({ http }) => ({ items: oauth.listPats(currentAdmin(http)) })),
      route.post(
        '/ai/tokens',
        ({ http, body }) => {
          http.status(201);
          return oauth.createPat(currentAdmin(http), body);
        },
        { schemas: { body: createTokenBodySchema } },
      ),
      route.delete(
        '/ai/tokens/:id',
        ({ http, params }) => oauth.revokePat(currentAdmin(http), params.id),
        {
          schemas: { params: idParamSchema },
        },
      ),

      route.get('/ai/clients', ({ http }) => ({ items: oauth.clients(currentAdmin(http)) })),
      route.delete(
        '/ai/clients/:id',
        ({ http, params }) => oauth.revokeClient(currentAdmin(http), params.id),
        { schemas: { params: idParamSchema } },
      ),

      route.get('/ai/audit', ({ query }) => oauth.audit(query), {
        schemas: { query: auditQuerySchema },
      }),
    ];
  },
);
