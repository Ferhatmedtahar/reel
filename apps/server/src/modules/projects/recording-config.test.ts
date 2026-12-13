import { DEFAULT_RECORDING_CONFIG, type CreatedProject, type RecordingConfig } from '@app/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import { ingest, json, loggedIn, type Harness } from '../../testing/harness.ts';

describe('recording settings', () => {
  let h: Harness;
  let project: CreatedProject;
  beforeEach(async () => {
    h = await loggedIn();
    project = await json<CreatedProject>(await h.post('/api/projects', { name: 'Shop' }));
  });
  afterEach(async () => {
    await h.close();
  });

  const get = async () =>
    json<RecordingConfig>(await h.get(`/api/projects/${project.id}/recording`));
  const put = (body: unknown) => h.put(`/api/projects/${project.id}/recording`, body);
  const publicConfig = (key = project.publicKey, headers: Record<string, string> = {}) =>
    h.get(`/v1/config?key=${key}`, { auth: false, csrf: false, headers });

  it('a new project has the defaults: records, error and warn logs, no canvas, no payloads', async () => {
    const c = await get();
    expect(c).toEqual(DEFAULT_RECORDING_CONFIG);
    expect(c).toMatchObject({
      recordSessions: true,
      canvas: { enabled: false },
      network: { timings: true, headers: false, requestBody: false, responseBody: false },
      privacy: { maskAllInputs: true, maskAllText: false },
    });
  });

  it('saves a full config and returns it; an empty object means the defaults', async () => {
    const custom = {
      ...DEFAULT_RECORDING_CONFIG,
      canvas: { enabled: true, fps: 8 },
      conditions: {
        ...DEFAULT_RECORDING_CONFIG.conditions,
        sampleRate: 0.25,
        minDurationSeconds: 5,
        urlAllow: ['/checkout*'],
        urlBlock: ['/admin'],
        eventTriggers: ['checkout_started'],
      },
      network: { ...DEFAULT_RECORDING_CONFIG.network, headers: true, ignoreUrls: ['analytics.'] },
    };
    expect((await put(custom)).status).toBe(200);
    expect(await get()).toEqual(custom);
    expect((await put({})).status).toBe(200);
    expect(await get()).toEqual(DEFAULT_RECORDING_CONFIG);
  });

  it('rejects bad values and keeps the old config', async () => {
    await put({ conditions: { sampleRate: 0.5 } });
    for (const bad of [
      { conditions: { sampleRate: 1.5 } },
      { conditions: { sampleRate: -1 } },
      { conditions: { minDurationSeconds: 99999 } },
      { conditions: { urlAllow: [''] } },
      { conditions: { urlAllow: Array.from({ length: 21 }, (_, i) => `/p${i}`) } },
      { canvas: { fps: 0 } },
      { canvas: { fps: 60 } },
      { consoleLogs: { levels: ['trace'] } },
      { recordSessions: 'yes' },
      { privacy: { maskSelectors: ['a'.repeat(201)] } },
    ]) {
      expect((await put(bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await get()).conditions.sampleRate).toBe(0.5);
  });

  it('needs a signed-in admin and the CSRF header; unknown project is 404', async () => {
    expect((await h.get(`/api/projects/${project.id}/recording`, { auth: false })).status).toBe(
      401,
    );
    expect(
      (await h.call('PUT', `/api/projects/${project.id}/recording`, { body: {}, csrf: false }))
        .status,
    ).toBe(403);
    expect((await h.get('/api/projects/nope/recording')).status).toBe(404);
  });

  it('the browser endpoint serves the config by public key, cacheable, without a session', async () => {
    await put({ recordSessions: false });
    const res = await publicConfig();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    expect((await json<RecordingConfig>(res)).recordSessions).toBe(false);
  });

  it('the browser endpoint refuses unknown keys and the secret key, and honours allowed origins', async () => {
    expect((await publicConfig('pk_nope')).status).toBe(401);
    expect((await publicConfig(project.secretKey)).status).toBe(401);
    expect(
      (await publicConfig(project.publicKey, { origin: 'https://shop.test' })).headers.get(
        'access-control-allow-origin',
      ),
    ).toBe('https://shop.test');
    await h.patch(`/api/projects/${project.id}`, { allowedOrigins: ['https://shop.test'] });
    expect((await publicConfig(project.publicKey, { origin: 'https://evil.test' })).status).toBe(
      403,
    );
    expect((await publicConfig(project.publicKey, { origin: 'https://shop.test' })).status).toBe(
      200,
    );
  });

  it('a stored value that no longer validates falls back to the defaults instead of breaking recording', async () => {
    h.db().sqlite.prepare('update projects set recording_config = ?').run('{"canvas":{"fps":999}}');
    expect(await get()).toEqual(DEFAULT_RECORDING_CONFIG);
    expect((await json<RecordingConfig>(await publicConfig())).recordSessions).toBe(true);
  });

  it('is removed with the project', async () => {
    await put({ recordSessions: false });
    expect((await h.del(`/api/projects/${project.id}`)).status).toBeLessThan(300);
    expect((await publicConfig()).status).toBe(401);
  });

  describe('network details', () => {
    const request = {
      method: 'POST',
      target: 'https://shop.test/api/login',
      status: 200,
      duration_ms: 12,
      req_headers: { 'Content-Type': 'application/json', Authorization: 'Bearer abc.def-ghi_123' },
      res_headers: { 'Set-Cookie': 'sid=1', 'X-Plan': 'pro' },
      req_body: JSON.stringify({ email: 'ada@example.com', password: 'hunter2' }),
      res_body: JSON.stringify({ ok: true, token: 'zzz' }),
    };
    const stored = async () => {
      const r = await ingest(h, project.publicKey, {
        events: [{ type: 'request', ts: Date.now(), props: request }],
      });
      expect(r.status).toBe(202);
      const row = h
        .db()
        .sqlite.prepare("select props from events where type = 'request'")
        .get() as { props: string };
      return JSON.parse(row.props) as Record<string, unknown>;
    };

    it('drops headers and bodies while the project has them off', async () => {
      const props = await stored();
      expect(props).toMatchObject({ method: 'POST', status: 200 });
      for (const k of ['req_headers', 'res_headers', 'req_body', 'res_body']) {
        expect(props).not.toHaveProperty(k);
      }
    });

    it('keeps what the project switched on, with credentials removed', async () => {
      await put({ network: { headers: true, requestBody: true, responseBody: false } });
      const props = await stored();
      expect(props.req_headers).toEqual({
        'content-type': 'application/json',
        authorization: '[redacted]',
      });
      expect(props.res_headers).toEqual({ 'set-cookie': '[redacted]', 'x-plan': 'pro' });
      expect(JSON.parse(props.req_body as string)).toEqual({
        email: '[email]',
        password: '[redacted]',
      });
      expect(props).not.toHaveProperty('res_body');
    });
  });

  describe('install status', () => {
    const status = (id = project.id) => h.get(`/api/projects/${id}/status`);

    it('is empty until the site sends its first event, then reports when', async () => {
      expect(await json<{ lastEventAt: number | null }>(await status())).toEqual({
        lastEventAt: null,
      });
      const ts = Date.now();
      await ingest(h, project.publicKey, { events: [{ ts }] });
      const after = await json<{ lastEventAt: number | null }>(await status());
      expect(after.lastEventAt).toBeGreaterThan(ts - 5000);
    });

    it('needs a login and a real project', async () => {
      expect((await h.get(`/api/projects/${project.id}/status`, { auth: false })).status).toBe(401);
      expect((await status('nope')).status).toBe(404);
    });
  });
});
