import { afterEach, describe, expect, it } from 'vite-plus/test';
import type { CreatedProject, Issue, Occurrence, Page, TimelineItem } from '@app/shared';
import { RateLimiter } from '../../common/rate-limiter.ts';
import { override } from '../../core/index.ts';
import { errorOccurrences, logs, requests } from '../../database/schema.ts';
import { ingest, ingestServer, json, makeHarness, type Harness } from '../../testing/harness.ts';
import { ServerIngestLimits } from './server.guard.ts';

const TRACE = '0af7651916cd43dd8448eb211c80319c';

describe('POST /v1/server', () => {
  let h: Harness;
  let project: CreatedProject;

  async function setup(options: Parameters<typeof makeHarness>[0] = {}) {
    h = makeHarness(options);
    await h.login();
    project = await json<CreatedProject>(await h.post('/api/projects', { name: 'Shop' }));
  }

  afterEach(async () => {
    await h?.close();
  });

  const issuesUrl = () => `/api/issues?projectId=${project.id}&from=0&to=${Date.now() + 60_000}`;

  const rows = () => {
    const { db } = h.db();
    return {
      requests: db.select().from(requests).all(),
      logs: db.select().from(logs).all(),
      occurrences: db.select().from(errorOccurrences).all(),
    };
  };

  describe('auth', () => {
    it('refuses an unknown key, a missing key and the public key', async () => {
      await setup();
      const ev = [{ type: 'log', level: 'info', message: 'hi' }];
      expect((await ingestServer(h, 'sk_nope_nope_nope', ev)).status).toBe(401);
      expect((await ingestServer(h, '', ev)).status).toBe(401);
      expect((await ingestServer(h, project.publicKey, ev)).status).toBe(401);
      expect(rows().logs).toHaveLength(0);
    });

    it('refuses any call that carries an Origin header, even with the right key', async () => {
      await setup();
      const res = await ingestServer(
        h,
        project.secretKey,
        [{ type: 'log', level: 'info', message: 'hi' }],
        { origin: 'https://shop.test' },
      );
      expect(res.status).toBe(403);
      expect(res.headers.get('access-control-allow-origin')).toBeNull();
      expect(rows().logs).toHaveLength(0);
    });

    it('stops accepting the old key as soon as it is rotated', async () => {
      await setup();
      const rotated = await json<{ secretKey: string }>(
        await h.post(`/api/projects/${project.id}/secret-key`),
      );
      expect(rotated.secretKey).toMatch(/^sk_/);
      const ev = [{ type: 'log', level: 'info', message: 'hi' }];
      expect((await ingestServer(h, project.secretKey, ev)).status).toBe(401);
      expect((await ingestServer(h, rotated.secretKey, ev)).status).toBe(202);
    });

    it('needs a dashboard login to rotate', async () => {
      await setup();
      h.clearCookie();
      expect((await h.post(`/api/projects/${project.id}/secret-key`)).status).toBe(401);
    });
  });

  describe('storing', () => {
    it('stores requests, logs and errors with their trace id', async () => {
      await setup();
      const res = await ingestServer(h, project.secretKey, [
        {
          type: 'request',
          method: 'post',
          route: '/api/orders/42',
          status: 500,
          duration_ms: 812.4,
          trace_id: TRACE,
        },
        {
          type: 'log',
          level: 'error',
          message: 'charge failed for ada@example.com',
          attrs: { card: '4242 4242 4242 4242', attempt: 2, nested: { no: true } },
          trace_id: TRACE,
        },
        {
          type: 'error',
          name: 'TypeError',
          message: 'x is undefined',
          stack: 'TypeError: x\n    at charge (/srv/app/pay.js:10:5)',
          trace_id: TRACE,
        },
      ]);
      expect(res.status).toBe(202);
      const r = rows();
      expect(r.requests).toEqual([
        expect.objectContaining({
          source: 'server',
          sessionId: null,
          method: 'POST',
          route: '/api/orders/:id',
          status: 500,
          durationMs: 812,
          traceId: TRACE,
        }),
      ]);
      expect(r.logs).toEqual([
        expect.objectContaining({
          source: 'server',
          level: 'error',
          message: 'charge failed for [email]',
          attrs: { card: '[number]', attempt: 2 },
          traceId: TRACE,
        }),
      ]);
      expect(r.occurrences).toEqual([
        expect.objectContaining({
          source: 'server',
          sessionId: null,
          visitorId: null,
          traceId: TRACE,
        }),
      ]);
    });

    it('files a backend error under an issue with no session and no affected user', async () => {
      await setup();
      await ingestServer(h, project.secretKey, [
        { type: 'error', name: 'Error', message: 'db down', trace_id: TRACE },
      ]);
      const issues = await json<Page<Issue>>(await h.get(issuesUrl()));
      expect(issues.items).toHaveLength(1);
      expect(issues.items[0]).toMatchObject({ count: 1, usersAffected: 0 });
      const occ = await json<Page<Occurrence>>(
        await h.get(`/api/issues/${issues.items[0]!.id}/occurrences`),
      );
      expect(occ.items[0]).toMatchObject({ sessionId: null, source: 'server', traceId: TRACE });
    });

    it('keeps the same message from browser and server as two issues', async () => {
      await setup();
      const now = Date.now();
      await ingest(h, project.publicKey, {
        events: [{ type: 'error', ts: now, props: { name: 'Error', message: 'boom' } }],
      });
      await ingestServer(h, project.secretKey, [{ type: 'error', name: 'Error', message: 'boom' }]);
      const issues = await json<Page<Issue>>(await h.get(issuesUrl()));
      expect(issues.items).toHaveLength(2);
    });

    it('stores nothing new when the same batch is retried', async () => {
      await setup();
      const body = JSON.stringify({
        batch_id: 'sbatch-retry-0001',
        sent_at: Date.now(),
        sdk: { name: '@app/node', version: '0' },
        events: [
          { id: 'sevt-retry-0001', ts: Date.now(), type: 'log', level: 'info', message: 'a' },
          { id: 'sevt-retry-0002', ts: Date.now(), type: 'error', message: 'b' },
          {
            id: 'sevt-retry-0003',
            ts: Date.now(),
            type: 'request',
            method: 'GET',
            status: 200,
            duration_ms: 1,
          },
        ],
      });
      const send = () =>
        h.app.request('/v1/server', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${project.secretKey}`,
          },
          body,
        });
      expect((await send()).status).toBe(202);
      expect((await send()).status).toBe(202);
      const r = rows();
      expect([r.logs.length, r.occurrences.length, r.requests.length]).toEqual([1, 1, 1]);
      const issues = await json<Page<Issue>>(await h.get(issuesUrl()));
      expect(issues.items[0]!.count).toBe(1);
    });

    it('rejects a bad batch with 400 and an oversized one with 413', async () => {
      await setup();
      expect(
        (await ingestServer(h, project.secretKey, [{ type: 'log', level: 'loud', message: 'x' }]))
          .status,
      ).toBe(400);
      const big = 'x'.repeat(300 * 1024);
      const res = await h.app.request('/v1/server', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${project.secretKey}`,
        },
        body: big,
      });
      expect(res.status).toBe(413);
    });

    it('answers 429 once a key is over its limit', async () => {
      await setup({
        overrides: [override(ServerIngestLimits, { perKey: new RateLimiter(1, 60_000) })],
      });
      const ev = [{ type: 'log', level: 'info', message: 'hi' }];
      expect((await ingestServer(h, project.secretKey, ev)).status).toBe(202);
      expect((await ingestServer(h, project.secretKey, ev)).status).toBe(429);
    });
  });

  describe('session timeline', () => {
    it('shows the backend side of a session through the trace id, even when it arrived first', async () => {
      await setup();
      const now = Date.now();
      // The backend reports first...
      await ingestServer(h, project.secretKey, [
        {
          type: 'request',
          method: 'POST',
          route: '/api/pay',
          status: 502,
          duration_ms: 40,
          trace_id: TRACE,
          ts: now - 900,
        },
        { type: 'error', message: 'gateway timeout', trace_id: TRACE, ts: now - 950 },
        { type: 'log', level: 'warn', message: 'retrying', trace_id: TRACE, ts: now - 980 },
        // A fast success and a request from another visitor never show.
        {
          type: 'request',
          method: 'GET',
          route: '/api/ok',
          status: 200,
          duration_ms: 5,
          trace_id: TRACE,
          ts: now - 970,
        },
        {
          type: 'error',
          message: 'someone else',
          trace_id: 'ffffffffffffffffffffffffffffffff',
          ts: now - 960,
        },
      ]);
      // ...then the browser batch with the request that carried the trace id.
      await ingest(h, project.publicKey, {
        session: 'sess-trace-1',
        events: [
          { type: 'pageview', ts: now - 2000, path: '/checkout' },
          {
            type: 'request',
            ts: now - 1000,
            props: { method: 'POST', target: '/api/pay', status: 502, trace_id: TRACE },
          },
          { type: 'log', ts: now - 800, props: { level: 'error', message: 'payment failed' } },
        ],
      });
      const sessionId = `${project.id}:sess-trace-1`;
      const { items } = await json<{ items: TimelineItem[] }>(
        await h.get(`/api/sessions/${encodeURIComponent(sessionId)}/timeline`),
      );
      expect(items.map((i) => [i.kind, i.label])).toEqual([
        ['pageview', '/checkout'],
        ['request', 'POST /api/pay 502'],
        ['log', 'server warn: retrying'],
        ['server_error', 'gateway timeout'],
        ['server_request', 'POST /api/pay 502 · 40 ms'],
        ['log', 'error: payment failed'],
      ]);
      expect(items.find((i) => i.kind === 'server_error')!.issueId).toBeTruthy();
    });
  });
});
