import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import type { CreatedProject, RedirectTo } from '@app/shared';
import { json, makeHarness, type Harness } from '../../testing/harness.ts';
import { isAllowedRedirectUri, pkceMatches } from './oauth-rules.ts';

const VERIFIER = 'a'.repeat(20) + 'B'.repeat(20) + '-._~123';
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url');
const REDIRECT = 'http://127.0.0.1:33418/callback';
const RESOURCE = 'https://analytics.example.com/mcp';

let h: Harness;
let project: CreatedProject;

afterEach(async () => {
  await h?.close();
});

async function setup() {
  h = makeHarness();
  await h.login();
  project = await json<CreatedProject>(await h.post('/api/projects', { name: 'Shop' }));
}

const form = (path: string, fields: Record<string, string>) =>
  h.app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  });

async function register(redirect = REDIRECT): Promise<string> {
  const res = await h.app.request('/oauth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_name: 'Claude Code', redirect_uris: [redirect] }),
  });
  expect(res.status).toBe(201);
  return (await json<{ client_id: string }>(res)).client_id;
}

const paramsFor = (clientId: string, extra: Record<string, string> = {}) => ({
  response_type: 'code',
  client_id: clientId,
  redirect_uri: REDIRECT,
  code_challenge: CHALLENGE,
  code_challenge_method: 'S256',
  state: 'xyz',
  resource: RESOURCE,
  ...extra,
});

/** Consent in the dashboard, then the redirect back to the client. Returns the code. */
async function consent(clientId: string, projectIds = [project.id]): Promise<string> {
  const res = await h.post('/api/oauth/consent', { params: paramsFor(clientId), projectIds });
  expect(res.status).toBe(200);
  const url = new URL((await json<RedirectTo>(res)).redirectTo);
  expect(`${url.origin}${url.pathname}`).toBe(REDIRECT);
  expect(url.searchParams.get('state')).toBe('xyz');
  expect(url.searchParams.get('iss')).toBe('https://analytics.example.com');
  return url.searchParams.get('code')!;
}

const exchange = (clientId: string, code: string, verifier = VERIFIER) =>
  form('/oauth/token', {
    grant_type: 'authorization_code',
    client_id: clientId,
    code,
    code_verifier: verifier,
    redirect_uri: REDIRECT,
    resource: RESOURCE,
  });

interface Tokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
}

const mcpStatus = async (token: string) =>
  (
    await h.app.request('/mcp', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    })
  ).status;

describe('OAuth rules', () => {
  it('allows https, loopback http and app schemes; refuses the rest', () => {
    for (const ok of [
      'https://claude.ai/api/mcp/auth_callback',
      'http://localhost:6274/callback',
      'http://127.0.0.1:9/cb',
      'cursor://anysphere.cursor-retrieval/oauth/callback',
    ])
      expect(isAllowedRedirectUri(ok), ok).toBe(true);
    for (const bad of [
      'http://evil.test/cb',
      'javascript:alert(1)',
      'data:text/html,x',
      'https://ok.test/cb#frag',
      'not a url',
    ])
      expect(isAllowedRedirectUri(bad), bad).toBe(false);
  });

  it('PKCE: only the matching verifier passes', () => {
    expect(pkceMatches(VERIFIER, CHALLENGE)).toBe(true);
    expect(pkceMatches(`${VERIFIER}x`, CHALLENGE)).toBe(false);
    expect(pkceMatches('short', CHALLENGE)).toBe(false);
  });
});

describe('discovery', () => {
  it('publishes authorization server and protected resource metadata', async () => {
    h = makeHarness();
    const as = await json<Record<string, unknown>>(
      await h.app.request('/.well-known/oauth-authorization-server'),
    );
    expect(as).toMatchObject({
      issuer: 'https://analytics.example.com',
      authorization_endpoint: 'https://analytics.example.com/oauth/authorize',
      token_endpoint: 'https://analytics.example.com/oauth/token',
      registration_endpoint: 'https://analytics.example.com/oauth/register',
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
    });
    for (const path of [
      '/.well-known/oauth-protected-resource',
      '/.well-known/oauth-protected-resource/mcp',
    ]) {
      const res = await h.app.request(path);
      expect(res.headers.get('access-control-allow-origin')).toBe('*');
      expect(await res.json()).toMatchObject({
        resource: RESOURCE,
        authorization_servers: ['https://analytics.example.com'],
      });
    }
  });

  it('answers /mcp without a token with 401 and a challenge pointing at the metadata', async () => {
    h = makeHarness();
    const res = await h.app.request('/mcp', { method: 'POST', body: '{}' });
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain(
      'resource_metadata="https://analytics.example.com/.well-known/oauth-protected-resource/mcp"',
    );
    expect(
      (
        await h.app.request('/mcp', {
          method: 'POST',
          headers: { authorization: 'Bearer mcp_at_nope' },
        })
      ).status,
    ).toBe(401);
  });
});

describe('registration', () => {
  it('refuses unsafe redirect URIs and confidential clients', async () => {
    h = makeHarness();
    const reg = (body: unknown) =>
      h.app.request('/oauth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    expect(await json(await reg({ redirect_uris: ['http://evil.test/cb'] }))).toMatchObject({
      error: 'invalid_redirect_uri',
    });
    expect((await reg({ redirect_uris: [] })).status).toBe(400);
    expect(
      await json(
        await reg({ redirect_uris: [REDIRECT], token_endpoint_auth_method: 'client_secret_basic' }),
      ),
    ).toMatchObject({ error: 'invalid_client_metadata' });
  });
});

describe('authorization code flow', () => {
  it('authorize sends the browser to the consent screen; bad requests are shown, never redirected out', async () => {
    await setup();
    const clientId = await register();
    const ok = await h.app.request(`/oauth/authorize?${new URLSearchParams(paramsFor(clientId))}`);
    expect(ok.status).toBe(302);
    expect(ok.headers.get('location')).toMatch(/^\/authorize\?.*client_id=/);

    const wrongRedirect = await h.app.request(
      `/oauth/authorize?${new URLSearchParams(paramsFor(clientId, { redirect_uri: 'https://evil.test/cb' }))}`,
    );
    expect(wrongRedirect.headers.get('location')).toMatch(
      /^\/authorize\?error=invalid_redirect_uri/,
    );

    const noPkce = await h.app.request(
      `/oauth/authorize?${new URLSearchParams({ ...paramsFor(clientId), code_challenge_method: 'plain' })}`,
    );
    expect(noPkce.headers.get('location')).toMatch(/^\/authorize\?error=invalid_request/);
  });

  it('consent needs the dashboard login and the CSRF header', async () => {
    await setup();
    const clientId = await register();
    const body = { params: paramsFor(clientId), projectIds: [project.id] };
    expect((await h.post('/api/oauth/consent', body, { csrf: false })).status).toBe(403);
    h.clearCookie();
    expect((await h.post('/api/oauth/consent', body)).status).toBe(401);
  });

  it('shows the client and the projects on the consent screen', async () => {
    await setup();
    const clientId = await register();
    const info = await json(
      await h.get(`/api/oauth/consent-info?${new URLSearchParams(paramsFor(clientId))}`),
    );
    expect(info).toMatchObject({
      clientName: 'Claude Code',
      redirectHost: '127.0.0.1:33418',
      projects: [{ id: project.id, name: 'Shop' }],
    });
  });

  it('exchanges a code once, with the right verifier, for working tokens', async () => {
    await setup();
    const clientId = await register();
    const code = await consent(clientId);
    expect(await json(await exchange(clientId, code, `${VERIFIER}x`))).toMatchObject({
      error: 'invalid_grant',
    });
    // The failed attempt used the code up: a stolen code cannot be retried with guesses.
    expect((await exchange(clientId, code)).status).toBe(400);

    const code2 = await consent(clientId);
    const res = await exchange(clientId, code2);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const t = await json<Tokens>(res);
    expect(t.token_type).toBe('Bearer');
    expect(t.expires_in).toBe(3600);
    expect(t.access_token).toMatch(/^mcp_at_/);
    expect(t.refresh_token).toMatch(/^mcp_rt_/);
    expect(await mcpStatus(t.access_token)).toBe(200);
    expect(await mcpStatus(t.refresh_token)).toBe(401);
    expect((await exchange(clientId, code2)).status).toBe(400);
  });

  it('refuses a code for another client, another redirect or another resource', async () => {
    await setup();
    const a = await register();
    const b = await register();
    const code = await consent(a);
    expect(await json(await exchange(b, code))).toMatchObject({ error: 'invalid_grant' });
    const code2 = await consent(a);
    expect(
      await json(
        await form('/oauth/token', {
          grant_type: 'authorization_code',
          client_id: a,
          code: code2,
          code_verifier: VERIFIER,
          redirect_uri: REDIRECT,
          resource: 'https://other.example.com/mcp',
        }),
      ),
    ).toMatchObject({ error: 'invalid_target' });
  });

  it('refuses consent for an unknown project', async () => {
    await setup();
    const clientId = await register();
    const res = await h.post('/api/oauth/consent', {
      params: paramsFor(clientId),
      projectIds: ['nope'],
    });
    expect(res.status).toBe(400);
  });

  it('deny sends the browser back with access_denied', async () => {
    await setup();
    const clientId = await register();
    const res = await json<RedirectTo>(
      await h.post('/api/oauth/deny', { params: paramsFor(clientId) }),
    );
    const url = new URL(res.redirectTo);
    expect(url.searchParams.get('error')).toBe('access_denied');
    expect(url.searchParams.get('state')).toBe('xyz');
  });
});

describe('refresh rotation and revocation', () => {
  async function login() {
    await setup();
    const clientId = await register();
    const t = await json<Tokens>(await exchange(clientId, await consent(clientId)));
    return { clientId, t };
  }
  const refresh = (clientId: string, token: string) =>
    form('/oauth/token', {
      grant_type: 'refresh_token',
      client_id: clientId,
      refresh_token: token,
    });

  it('rotates: each refresh token works once and returns a new pair', async () => {
    const { clientId, t } = await login();
    const next = await json<Tokens>(await refresh(clientId, t.refresh_token));
    expect(next.refresh_token).not.toBe(t.refresh_token);
    expect(await mcpStatus(next.access_token)).toBe(200);
  });

  it('a reused refresh token revokes the whole login', async () => {
    const { clientId, t } = await login();
    const next = await json<Tokens>(await refresh(clientId, t.refresh_token));
    expect(await json(await refresh(clientId, t.refresh_token))).toMatchObject({
      error: 'invalid_grant',
    });
    expect(await mcpStatus(next.access_token)).toBe(401);
    expect((await refresh(clientId, next.refresh_token)).status).toBe(400);
  });

  it('revoking the refresh token ends the login; disconnecting the client too', async () => {
    const { clientId, t } = await login();
    expect(
      (await form('/oauth/revoke', { token: t.refresh_token, client_id: clientId })).status,
    ).toBe(200);
    expect(await mcpStatus(t.access_token)).toBe(401);

    const again = await json<Tokens>(await exchange(clientId, await consent(clientId)));
    const clients = await json<{ items: { id: string; activeGrants: number }[] }>(
      await h.get('/api/ai/clients'),
    );
    expect(clients.items).toEqual([expect.objectContaining({ id: clientId, activeGrants: 1 })]);
    expect((await h.del(`/api/ai/clients/${clientId}`)).status).toBe(204);
    expect(await mcpStatus(again.access_token)).toBe(401);
  });
});

describe('personal access tokens', () => {
  it('are shown once, listed without the secret, work on /mcp and stop when revoked', async () => {
    await setup();
    const res = await h.post('/api/ai/tokens', { name: 'CI agent', projectIds: [project.id] });
    expect(res.status).toBe(201);
    const created = await json<{ id: string; token: string; expiresAt: number; createdAt: number }>(
      res,
    );
    expect(created.token).toMatch(/^pat_/);
    expect(created.expiresAt - created.createdAt).toBe(90 * 86_400_000);
    const list = await json<{ items: Record<string, unknown>[] }>(await h.get('/api/ai/tokens'));
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).not.toHaveProperty('token');
    expect(JSON.stringify(list)).not.toContain(created.token);

    expect(await mcpStatus(created.token)).toBe(200);
    expect((await h.del(`/api/ai/tokens/${created.id}`)).status).toBe(204);
    expect(await mcpStatus(created.token)).toBe(401);
  });

  it('refuse a lifetime over 365 days', async () => {
    await setup();
    const res = await h.post('/api/ai/tokens', {
      name: 'x',
      projectIds: [project.id],
      expiresInDays: 400,
    });
    expect(res.status).toBe(400);
  });
});
