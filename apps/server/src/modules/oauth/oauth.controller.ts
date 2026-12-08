import { authorizeParamsSchema } from '@app/shared';
import type { Context } from 'hono';
import { defineController } from '../../core/index.ts';
import { McpEnabledGuard, OAuthRateLimitGuard } from './oauth.guard.ts';
import { OAuthError } from './oauth-rules.ts';
import { OAuthService } from './oauth.service.ts';

/**
 * Public OAuth 2.1 endpoints for MCP clients (they are cross-origin and cookie-less, so CORS is open and no
 * cookie is ever read here). Errors use the RFC 6749 JSON shape, not the dashboard's error shape.
 */
export const OAuthController = defineController(
  '',
  { guards: [McpEnabledGuard] },
  ({ inject, route }) => {
    const oauth = inject(OAuthService);

    const json = (http: Context, body: unknown, status: 200 | 201 | 400 | 401 = 200) => {
      http.header('Access-Control-Allow-Origin', '*');
      http.header('Cache-Control', 'no-store');
      return http.json(body as object, status);
    };
    const fail = (http: Context, e: unknown) => {
      if (e instanceof OAuthError) {
        if (e.status === 401) http.header('WWW-Authenticate', 'Basic realm="oauth"');
        return json(http, e.toJSON(), e.status);
      }
      throw e;
    };
    const preflight = route.options('/oauth/:any', ({ http }) => {
      http.header('Access-Control-Allow-Origin', '*');
      http.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      http.header(
        'Access-Control-Allow-Headers',
        'content-type, authorization, mcp-protocol-version',
      );
      http.header('Access-Control-Max-Age', '86400');
      return http.body(null, 204);
    });
    const form = async (http: Context): Promise<Record<string, unknown>> => {
      const type = http.req.header('content-type') ?? '';
      if (type.includes('application/json')) {
        try {
          return (await http.req.json()) as Record<string, unknown>;
        } catch {
          return {};
        }
      }
      return (await http.req.parseBody()) as Record<string, unknown>;
    };

    return [
      route.get('/.well-known/oauth-authorization-server', ({ http }) =>
        json(http, oauth.metadata()),
      ),
      route.get('/.well-known/oauth-protected-resource', ({ http }) =>
        json(http, oauth.protectedResource()),
      ),
      // RFC 9728 path-inserted form for the `/mcp` resource, which clients try first.
      route.get('/.well-known/oauth-protected-resource/mcp', ({ http }) =>
        json(http, oauth.protectedResource()),
      ),
      preflight,

      route.post(
        '/oauth/register',
        async ({ http }) => {
          try {
            return json(http, oauth.register(await form(http)), 201);
          } catch (e) {
            return fail(http, e);
          }
        },
        { guards: [OAuthRateLimitGuard] },
      ),

      // The browser lands here from the AI tool. Valid requests go on to the dashboard consent screen; invalid
      // ones are shown there too, never bounced to an unverified redirect URI.
      route.get('/oauth/authorize', ({ http }) => {
        const parsed = authorizeParamsSchema.safeParse(http.req.query());
        const problem = (error: string, description: string) =>
          http.redirect(
            `/authorize?${new URLSearchParams({ error, error_description: description })}`,
            302,
          );
        if (!parsed.success) {
          return problem(
            'invalid_request',
            'The AI tool sent an incomplete request (it needs response_type=code and a PKCE S256 challenge).',
          );
        }
        try {
          return http.redirect(oauth.startAuthorize(parsed.data), 302);
        } catch (e) {
          if (e instanceof OAuthError) return problem(e.error, e.description);
          throw e;
        }
      }),

      route.post(
        '/oauth/token',
        async ({ http }) => {
          try {
            return json(http, oauth.token(await form(http)));
          } catch (e) {
            return fail(http, e);
          }
        },
        { guards: [OAuthRateLimitGuard] },
      ),

      route.post(
        '/oauth/revoke',
        async ({ http }) => {
          oauth.revoke(await form(http));
          return json(http, {});
        },
        { guards: [OAuthRateLimitGuard] },
      ),
    ];
  },
);
