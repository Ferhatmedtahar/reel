import type { Context } from 'hono';
import { defineController } from '../../core/index.ts';
import { McpLimits } from './mcp.guard.ts';
import { McpEnabledGuard } from '../oauth/oauth.guard.ts';
import { OAuthService } from '../oauth/oauth.service.ts';
import { McpService } from './mcp.service.ts';

/**
 * `/mcp`, the MCP Streamable HTTP endpoint (stateless, JSON responses). Bearer auth is checked here rather
 * than in a guard because MCP clients need the RFC 9728 `WWW-Authenticate` challenge to find the login.
 */
export const McpController = defineController(
  '',
  { guards: [McpEnabledGuard] },
  ({ inject, route }) => {
    const mcp = inject(McpService);
    const oauth = inject(OAuthService);
    const { perToken } = inject(McpLimits);
    const challenge = `Bearer resource_metadata="${oauth.issuer}/.well-known/oauth-protected-resource/mcp", scope="mcp:read"`;

    const deny = (
      http: Context,
      error: 'invalid_token' | 'invalid_request',
      description: string,
    ) => {
      http.header(
        'WWW-Authenticate',
        error === 'invalid_request'
          ? challenge
          : `${challenge}, error="${error}", error_description="${description}"`,
      );
      return http.json({ error, error_description: description }, 401);
    };

    const serve = async ({ http }: { http: Context }) => {
      const header = http.req.header('authorization') ?? '';
      const match = /^Bearer\s+(\S+)$/i.exec(header);
      if (!match) return deny(http, 'invalid_request', 'A bearer token is required');
      const token = match[1]!;
      const who = oauth.verify(token);
      if (!who) return deny(http, 'invalid_token', 'The token is unknown, expired or revoked');
      const limited = perToken.hit(who.tokenId);
      if (!limited.allowed) {
        http.header('Retry-After', String(limited.retryAfterSeconds));
        return http.json({ error: 'rate_limited', error_description: 'Too many requests' }, 429);
      }
      return mcp.handle(http.req.raw, who, token);
    };

    return [route.post('/mcp', serve), route.get('/mcp', serve), route.delete('/mcp', serve)];
  },
);
