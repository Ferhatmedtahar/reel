import { createHmac, randomBytes } from 'node:crypto';
import {
  MCP_SCOPE,
  type AdminMe,
  type ApiTokenInfo,
  type AuthorizeParams,
  type ConsentInfo,
  type CreatedApiToken,
  type CreateTokenBody,
  type OAuthClientInfo,
  type Page,
  type PageQuery,
  type AuditEntry,
} from '@app/shared';
import { newId } from '../../common/ids.ts';
import { Config } from '../../config/config.ts';
import { defineProvider, NotFoundException, ValidationException } from '../../core/index.ts';
import { ProjectsService } from '../projects/projects.service.ts';
import { isAllowedRedirectUri, OAuthError, pkceMatches, TOKEN_PREFIX } from './oauth-rules.ts';
import { OAuthRepo, type TokenRow } from './oauth.repo.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
export const ACCESS_TTL_MS = 60 * MINUTE;
export const REFRESH_TTL_MS = 30 * DAY;
const CODE_TTL_MS = 10 * MINUTE;
/** lastUsedAt is a hint for the UI; writing it on every call would turn every read into a write. */
const TOUCH_EVERY_MS = MINUTE;
const AUDIT_KEEP_MS = 90 * DAY;

/** Who is calling `/mcp`, resolved from a valid token. */
export interface Principal {
  tokenId: string;
  adminId: string;
  /** OAuth client id, or `pat` for a personal token. */
  clientId: string;
  /** Shown in the audit log: the client name or the personal token's name. */
  actor: string;
  projectIds: string[];
  scopes: string[];
  /** Epoch ms. */
  expiresAt: number;
}

export interface TokenResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
  scope: string;
}

const str = (v: unknown, max = 2048): string | undefined =>
  typeof v === 'string' && v.length > 0 && v.length <= max ? v : undefined;

export const OAuthService = defineProvider('OAuthService', (inject) => {
  const config = inject(Config);
  const repo = inject(OAuthRepo);
  const projects = inject(ProjectsService);

  const issuer = config.PUBLIC_URL.replace(/\/+$/, '');
  const resource = `${issuer}/mcp`;
  const hash = (token: string) =>
    createHmac('sha256', config.SESSION_SECRET).update(token).digest('hex');
  const secret = (prefix: string) => `${prefix}${randomBytes(32).toString('base64url')}`;

  /** Codes live minutes, dead tokens are kept 30 days for the UI, then dropped. Run on boot and daily. */
  const housekeeping = (now: number): void => {
    repo.deleteExpiredCodes(now);
    repo.deleteDeadTokens(now - 30 * DAY);
    repo.deleteStaleClients(now - DAY);
    repo.deleteAuditBefore(now - AUDIT_KEEP_MS);
  };
  housekeeping(Date.now());

  const checkProjects = (ids: string[]): string[] => {
    const known = new Set(projects.all().map((p) => p.id));
    const unique = [...new Set(ids)];
    const unknown = unique.filter((id) => !known.has(id));
    if (unknown.length > 0) {
      throw new ValidationException({ where: 'body', issues: [{ path: ['projectIds'], unknown }] });
    }
    return unique;
  };

  /** Checks an authorization request against the registered client. Throws OAuthError. */
  const checkAuthorize = (p: AuthorizeParams) => {
    const client = repo.findClient(p.client_id);
    if (!client) throw new OAuthError('invalid_client', 'Unknown client_id');
    if (!client.redirectUris.includes(p.redirect_uri)) {
      throw new OAuthError(
        'invalid_redirect_uri',
        'redirect_uri is not registered for this client',
      );
    }
    if (p.resource !== undefined && p.resource.replace(/\/+$/, '') !== resource) {
      throw new OAuthError('invalid_target', `resource must be ${resource}`);
    }
    if (p.scope !== undefined && p.scope.split(' ').some((s) => s && s !== MCP_SCOPE)) {
      throw new OAuthError('invalid_scope', `The only scope is ${MCP_SCOPE}`);
    }
    return client;
  };

  const backTo = (p: AuthorizeParams, params: Record<string, string>): string => {
    const url = new URL(p.redirect_uri);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    if (p.state !== undefined) url.searchParams.set('state', p.state);
    url.searchParams.set('iss', issuer);
    return url.toString();
  };

  const issuePair = (
    base: Pick<TokenRow, 'clientId' | 'adminId' | 'projectIds' | 'scope'>,
    familyId: string,
    now: number,
  ): TokenResponse => {
    const access = secret(TOKEN_PREFIX.access);
    const refresh = secret(TOKEN_PREFIX.refresh);
    const common = { ...base, name: null, familyId, createdAt: now, revokedAt: null, usedAt: null };
    repo.insertToken({
      ...common,
      id: newId(),
      tokenHash: hash(access),
      kind: 'access',
      expiresAt: now + ACCESS_TTL_MS,
      lastUsedAt: null,
    });
    repo.insertToken({
      ...common,
      id: newId(),
      tokenHash: hash(refresh),
      kind: 'refresh',
      expiresAt: now + REFRESH_TTL_MS,
      lastUsedAt: null,
    });
    return {
      access_token: access,
      token_type: 'Bearer',
      expires_in: ACCESS_TTL_MS / 1000,
      refresh_token: refresh,
      scope: base.scope,
    };
  };

  const toInfo = (t: TokenRow, clientName?: string): ApiTokenInfo => ({
    id: t.id,
    kind: t.kind === 'pat' ? 'pat' : 'oauth',
    name: t.name ?? clientName ?? 'AI client',
    projectIds: t.projectIds,
    createdAt: t.createdAt,
    expiresAt: t.expiresAt,
    lastUsedAt: t.lastUsedAt,
  });

  return {
    issuer,
    resource,

    /** RFC 8414 authorization server metadata. */
    metadata() {
      return {
        issuer,
        authorization_endpoint: `${issuer}/oauth/authorize`,
        token_endpoint: `${issuer}/oauth/token`,
        registration_endpoint: `${issuer}/oauth/register`,
        revocation_endpoint: `${issuer}/oauth/revoke`,
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['none'],
        revocation_endpoint_auth_methods_supported: ['none'],
        scopes_supported: [MCP_SCOPE],
        authorization_response_iss_parameter_supported: true,
      };
    },

    /** RFC 9728 protected resource metadata for `/mcp`. */
    protectedResource() {
      return {
        resource,
        authorization_servers: [issuer],
        scopes_supported: [MCP_SCOPE],
        bearer_methods_supported: ['header'],
        resource_name: 'Replay (read-only)',
      };
    },

    /** RFC 7591 dynamic registration. Public clients only: no secret is issued. */
    register(body: unknown) {
      const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
      const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris : [];
      if (uris.length === 0 || uris.length > 10 || !uris.every((u) => typeof u === 'string')) {
        throw new OAuthError('invalid_redirect_uri', 'redirect_uris must list 1 to 10 URIs');
      }
      const bad = (uris as string[]).find((u) => !isAllowedRedirectUri(u));
      if (bad) {
        throw new OAuthError(
          'invalid_redirect_uri',
          `Not allowed: ${bad.slice(0, 200)} (use https, a loopback http address, or an app scheme)`,
        );
      }
      const method = b.token_endpoint_auth_method;
      if (method !== undefined && method !== 'none') {
        throw new OAuthError(
          'invalid_client_metadata',
          'Only public clients are supported (token_endpoint_auth_method "none")',
        );
      }
      const grants = Array.isArray(b.grant_types) ? b.grant_types : ['authorization_code'];
      if (!grants.every((g) => g === 'authorization_code' || g === 'refresh_token')) {
        throw new OAuthError('invalid_client_metadata', 'Unsupported grant_types');
      }
      // The name is shown on the consent screen: no control characters that could fake a line break.
      const name = [...(str(b.client_name, 100) ?? 'MCP client')]
        .filter((c) => c.charCodeAt(0) >= 32)
        .join('');
      const row = {
        id: `mcp_client_${randomBytes(12).toString('base64url')}`,
        name,
        redirectUris: uris as string[],
        createdAt: Date.now(),
        lastUsedAt: null,
      };
      repo.insertClient(row);
      return {
        client_id: row.id,
        client_id_issued_at: Math.floor(row.createdAt / 1000),
        client_name: row.name,
        redirect_uris: row.redirectUris,
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      };
    },

    /**
     * `GET /oauth/authorize`: errors about the client or redirect URI are shown, never redirected (an attacker
     * could otherwise bounce users to any URL). Returns the dashboard consent URL.
     */
    startAuthorize(p: AuthorizeParams): string {
      checkAuthorize(p);
      const url = new URL(`${issuer}/authorize`);
      for (const [k, v] of Object.entries(p)) if (v !== undefined) url.searchParams.set(k, v);
      return `${url.pathname}${url.search}`;
    },

    consentInfo(p: AuthorizeParams): ConsentInfo {
      const client = checkAuthorize(p);
      return {
        clientId: client.id,
        clientName: client.name,
        redirectHost: new URL(p.redirect_uri).host || new URL(p.redirect_uri).protocol,
        projects: projects.all().map((x) => ({ id: x.id, name: x.name })),
      };
    },

    /** The admin said yes: issue a single-use code bound to the client, redirect URI, PKCE and projects. */
    approve(admin: AdminMe, p: AuthorizeParams, projectIds: string[]): string {
      checkAuthorize(p);
      const ids = checkProjects(projectIds);
      const code = secret(TOKEN_PREFIX.code);
      repo.insertCode({
        codeHash: hash(code),
        clientId: p.client_id,
        adminId: admin.id,
        redirectUri: p.redirect_uri,
        codeChallenge: p.code_challenge,
        projectIds: ids,
        scope: MCP_SCOPE,
        expiresAt: Date.now() + CODE_TTL_MS,
        usedAt: null,
      });
      return backTo(p, { code });
    },

    deny(p: AuthorizeParams): string {
      checkAuthorize(p);
      return backTo(p, { error: 'access_denied', error_description: 'The user declined' });
    },

    /** `POST /oauth/token` (form fields). Throws OAuthError. */
    token(form: Record<string, unknown>, now = Date.now()): TokenResponse {
      const grant = str(form.grant_type, 64);
      const clientId = str(form.client_id, 64);
      if (!clientId) throw new OAuthError('invalid_client', 'client_id is required', 401);
      const client = repo.findClient(clientId);
      if (!client) throw new OAuthError('invalid_client', 'Unknown client_id', 401);
      const requested = str(form.resource);
      if (requested !== undefined && requested.replace(/\/+$/, '') !== resource) {
        throw new OAuthError('invalid_target', `resource must be ${resource}`);
      }

      if (grant === 'authorization_code') {
        const code = str(form.code, 256);
        const verifier = str(form.code_verifier, 128);
        const redirectUri = str(form.redirect_uri);
        if (!code || !verifier || !redirectUri) {
          throw new OAuthError(
            'invalid_request',
            'code, code_verifier and redirect_uri are required',
          );
        }
        const row = repo.consumeCode(hash(code), now);
        if (
          !row ||
          row.expiresAt < now ||
          row.clientId !== clientId ||
          row.redirectUri !== redirectUri ||
          !pkceMatches(verifier, row.codeChallenge)
        ) {
          throw new OAuthError(
            'invalid_grant',
            'The code is invalid, expired, used or does not match',
          );
        }
        repo.touchClient(clientId, now);
        return issuePair(
          { clientId, adminId: row.adminId, projectIds: row.projectIds, scope: row.scope },
          newId(),
          now,
        );
      }

      if (grant === 'refresh_token') {
        const raw = str(form.refresh_token, 256);
        if (!raw) throw new OAuthError('invalid_request', 'refresh_token is required');
        const row = repo.findTokenByHash(hash(raw));
        if (!row || row.kind !== 'refresh' || row.clientId !== clientId) {
          throw new OAuthError('invalid_grant', 'Unknown refresh token');
        }
        if (row.revokedAt !== null || row.expiresAt < now) {
          throw new OAuthError('invalid_grant', 'The refresh token expired or was revoked');
        }
        // Rotation: a refresh token works once. A second use means it was copied, so the whole login dies.
        if (!repo.useRefresh(row.id, now)) {
          repo.revokeFamily(row.familyId!, now);
          throw new OAuthError('invalid_grant', 'The refresh token was already used');
        }
        repo.touchClient(clientId, now);
        const { adminId, projectIds, scope } = row;
        return issuePair({ clientId, adminId, projectIds, scope }, row.familyId!, now);
      }

      throw new OAuthError('unsupported_grant_type', 'Use authorization_code or refresh_token');
    },

    /** RFC 7009: always succeeds from the caller's view. Revoking a refresh token ends its whole login. */
    revoke(form: Record<string, unknown>, now = Date.now()): void {
      const raw = str(form.token, 256);
      if (!raw) return;
      const row = repo.findTokenByHash(hash(raw));
      if (!row || row.kind === 'pat') return;
      const clientId = str(form.client_id, 64);
      if (clientId && row.clientId !== clientId) return;
      if (row.familyId) repo.revokeFamily(row.familyId, now);
      else repo.revokeToken(row.id, now);
    },

    /** Resolves a bearer token for `/mcp`. Null when unknown, expired, revoked or not an access credential. */
    verify(raw: string, now = Date.now()): Principal | null {
      if (!raw.startsWith(TOKEN_PREFIX.access) && !raw.startsWith(TOKEN_PREFIX.pat)) return null;
      const row = repo.findTokenByHash(hash(raw));
      if (!row || row.kind === 'refresh' || row.revokedAt !== null || row.expiresAt <= now) {
        return null;
      }
      let actor = row.name ?? 'Personal token';
      if (row.clientId) {
        const client = repo.findClient(row.clientId);
        if (!client) return null;
        actor = client.name;
      }
      if (row.lastUsedAt === null || now - row.lastUsedAt > TOUCH_EVERY_MS) {
        repo.touchToken(row.id, now);
      }
      return {
        tokenId: row.id,
        adminId: row.adminId,
        clientId: row.clientId ?? 'pat',
        actor,
        projectIds: row.projectIds,
        scopes: row.scope.split(' '),
        expiresAt: row.expiresAt,
      };
    },

    createPat(admin: AdminMe, body: CreateTokenBody, now = Date.now()): CreatedApiToken {
      const ids = checkProjects(body.projectIds);
      const token = secret(TOKEN_PREFIX.pat);
      const row: TokenRow = {
        id: newId(),
        tokenHash: hash(token),
        kind: 'pat',
        name: body.name,
        familyId: null,
        clientId: null,
        adminId: admin.id,
        projectIds: ids,
        scope: MCP_SCOPE,
        createdAt: now,
        expiresAt: now + body.expiresInDays * DAY,
        revokedAt: null,
        usedAt: null,
        lastUsedAt: null,
      };
      repo.insertToken(row);
      return { ...toInfo(row), token };
    },

    listPats(admin: AdminMe): ApiTokenInfo[] {
      return repo.activePats(admin.id, Date.now()).map((t) => toInfo(t));
    },

    revokePat(admin: AdminMe, id: string): void {
      const row = repo.findToken(id);
      if (!row || row.kind !== 'pat' || row.adminId !== admin.id) {
        throw new NotFoundException('Token not found');
      }
      repo.revokeToken(id, Date.now());
    },

    clients(admin: AdminMe): OAuthClientInfo[] {
      return repo.clientsOf(admin.id, Date.now());
    },

    /** Ends every login of a client at once. The registration stays, so the audit log keeps its name. */
    revokeClient(admin: AdminMe, id: string): void {
      if (!repo.clientsOf(admin.id, Date.now()).some((c) => c.id === id)) {
        throw new NotFoundException('Client not found');
      }
      repo.revokeClientTokens(id, Date.now());
    },

    audit(q: PageQuery): Page<AuditEntry> {
      return repo.auditPage(q.cursor, q.limit);
    },

    /** Called by the MCP module for every tool call. `tokenId` is null for in-process calls (the assistant). */
    record(entry: Omit<AuditEntry, 'id'> & { tokenId: string | null; adminId: string }): void {
      repo.insertAudit({ id: newId(), ...entry });
    },

    /** Drops audit rows older than 90 days. Runs on boot; the retention job (M7) runs it daily. */
    pruneAudit(now = Date.now()): void {
      repo.deleteAuditBefore(now - AUDIT_KEEP_MS);
    },
    housekeeping,
  };
});
