import { afterEach, describe, expect, it } from 'vite-plus/test';
import { adminSessions } from '../../database/schema.ts';
import { json, makeHarness, PASSWORD, type Harness } from '../../testing/harness.ts';

let h: Harness;
afterEach(() => h.close());

describe('login', () => {
  it('sets an httpOnly, SameSite=Lax, Secure cookie and returns the admin', async () => {
    h = makeHarness();
    const res = await h.login();
    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({ email: 'admin@localhost' });
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^sid=/);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Secure'); // PUBLIC_URL is https in the harness
    expect(cookie).toContain('Max-Age=604800');
  });

  it('does not mark the cookie Secure on plain http (local use)', async () => {
    h = makeHarness({ env: { PUBLIC_URL: 'http://localhost:3000' } });
    const res = await h.login();
    expect(res.headers.get('set-cookie')).not.toContain('Secure');
  });

  it('rejects a wrong password with 401 and no cookie', async () => {
    h = makeHarness();
    const res = await h.login('nope-nope-nope');
    expect(res.status).toBe(401);
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(await json(res)).toEqual({
      error: { code: 'unauthorized', message: 'Invalid password' },
    });
  });

  it('rejects an empty body with 400 validation_failed', async () => {
    h = makeHarness();
    const res = await h.post('/api/auth/login', {}, { auth: false });
    expect(res.status).toBe(400);
  });

  it('stores only a hash of the token, never the cookie value', async () => {
    h = makeHarness();
    await h.login();
    const token = h.cookie().replace('sid=', '');
    const rows = h.db().db.select().from(adminSessions).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tokenHash).not.toBe(token);
    expect(JSON.stringify(rows)).not.toContain(token);
  });
});

describe('session', () => {
  it('GET /api/auth/me needs the cookie', async () => {
    h = makeHarness();
    expect((await h.get('/api/auth/me')).status).toBe(401);
    await h.login();
    const me = await h.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(await json(me)).toMatchObject({ email: 'admin@localhost' });
  });

  it('a made-up cookie is rejected', async () => {
    h = makeHarness();
    const res = await h.get('/api/auth/me', {
      headers: { cookie: 'sid=not-a-real-token' },
      auth: false,
    });
    expect(res.status).toBe(401);
  });

  it('logout ends the session on the server, not just in the browser', async () => {
    h = makeHarness();
    await h.login();
    const stolen = h.cookie();
    expect((await h.post('/api/auth/logout')).status).toBe(204);
    const replay = await h.get('/api/auth/me', { headers: { cookie: stolen }, auth: false });
    expect(replay.status).toBe(401);
  });

  it('an expired session is rejected and deleted', async () => {
    h = makeHarness();
    await h.login();
    h.db()
      .sqlite.prepare('update admin_sessions set expires_at = ?')
      .run(Date.now() - 1000);
    expect((await h.get('/api/auth/me')).status).toBe(401);
    expect(h.db().db.select().from(adminSessions).all()).toHaveLength(0);
  });

  it('changing ADMIN_PASSWORD invalidates existing sessions at next boot', async () => {
    h = makeHarness();
    await h.login();
    const oldCookie = h.cookie();
    const dir = h.dir;
    await h.container.close();

    const next = makeHarness({ dataDir: dir, password: 'a-brand-new-password' });
    expect(
      (await next.get('/api/auth/me', { headers: { cookie: oldCookie }, auth: false })).status,
    ).toBe(401);
    expect((await next.login(PASSWORD)).status).toBe(401);
    expect((await next.login('a-brand-new-password')).status).toBe(200);
    await next.container.close();
    h = makeHarness(); // afterEach closes this one and removes its own dir
  });
});

describe('csrf', () => {
  it('a mutating request without the custom header is 403', async () => {
    h = makeHarness();
    await h.login();
    const res = await h.post('/api/projects', { name: 'x' }, { csrf: false });
    expect(res.status).toBe(403);
    expect(await json(res)).toMatchObject({ error: { code: 'forbidden' } });
  });

  it('login itself requires the header too', async () => {
    h = makeHarness();
    const res = await h.post(
      '/api/auth/login',
      { password: PASSWORD },
      { csrf: false, auth: false },
    );
    expect(res.status).toBe(403);
  });

  it('GET needs no header', async () => {
    h = makeHarness();
    await h.login();
    expect((await h.get('/api/projects', { csrf: false })).status).toBe(200);
  });
});

describe('login rate limit', () => {
  it('blocks the 11th attempt with 429 and Retry-After', async () => {
    h = makeHarness();
    for (let i = 0; i < 10; i++) expect((await h.login('wrong-password-x')).status).toBe(401);
    const blocked = await h.login('wrong-password-x');
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    // Even the right password is refused while blocked.
    expect((await h.login()).status).toBe(429);
  });

  it('a successful login clears the counter', async () => {
    h = makeHarness();
    for (let i = 0; i < 9; i++) await h.login('wrong-password-x');
    expect((await h.login()).status).toBe(200);
    for (let i = 0; i < 9; i++) expect((await h.login('wrong-password-x')).status).toBe(401);
  });
});
