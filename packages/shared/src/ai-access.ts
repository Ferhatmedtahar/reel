import { z } from 'zod';
import { pageQuerySchema } from './pagination.ts';

/** The only scope there is: read everything the token's projects hold. */
export const MCP_SCOPE = 'mcp:read';
export const PAT_DEFAULT_DAYS = 90;
export const PAT_MAX_DAYS = 365;

export interface ApiTokenInfo {
  id: string;
  kind: 'pat' | 'oauth';
  /** Personal token name, or the OAuth client's name. */
  name: string;
  projectIds: string[];
  createdAt: number;
  expiresAt: number;
  lastUsedAt: number | null;
}

/** Returned once, at creation. Only a hash is stored. */
export interface CreatedApiToken extends ApiTokenInfo {
  token: string;
}

export const createTokenBodySchema = z.object({
  name: z.string().trim().min(1).max(80),
  projectIds: z.array(z.string().min(1).max(64)).min(1).max(100),
  expiresInDays: z.number().int().min(1).max(PAT_MAX_DAYS).default(PAT_DEFAULT_DAYS),
});
export type CreateTokenBody = z.infer<typeof createTokenBodySchema>;

export interface OAuthClientInfo {
  id: string;
  name: string;
  createdAt: number;
  lastUsedAt: number | null;
  /** Logins (token families) still valid for this client. */
  activeGrants: number;
}

export type AuditResult = 'ok' | 'error' | 'denied';

export interface AuditEntry {
  id: string;
  ts: number;
  actor: string;
  tool: string;
  projectId: string | null;
  args: string;
  result: AuditResult;
  durationMs: number;
}

export const auditQuerySchema = pageQuerySchema;

/** The authorization request the consent screen shows, exactly as the client sent it to `/oauth/authorize`. */
export const authorizeParamsSchema = z.object({
  response_type: z.literal('code'),
  client_id: z.string().min(1).max(64),
  redirect_uri: z.string().min(1).max(2048),
  code_challenge: z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/),
  code_challenge_method: z.literal('S256'),
  state: z.string().max(1024).optional(),
  scope: z.string().max(256).optional(),
  resource: z.string().max(2048).optional(),
});
export type AuthorizeParams = z.infer<typeof authorizeParamsSchema>;

export interface ConsentInfo {
  clientId: string;
  clientName: string;
  /** Where the browser goes back to, shown so the admin can spot a lookalike client. */
  redirectHost: string;
  projects: { id: string; name: string }[];
}

export const consentBodySchema = z.object({
  params: authorizeParamsSchema,
  projectIds: z.array(z.string().min(1).max(64)).min(1).max(100),
});
export type ConsentBody = z.infer<typeof consentBodySchema>;

export const denyBodySchema = z.object({ params: authorizeParamsSchema });

export interface RedirectTo {
  redirectTo: string;
}
