import { gzipSync } from 'node:zlib';
import { count, eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import type { CreatedProject, EventBatch } from '@app/shared';
import { RateLimiter } from '../../common/rate-limiter.ts';
import { override } from '../../core/index.ts';
import { events, sessions, visitors } from '../../database/schema.ts';
import { json, makeHarness, type Harness } from '../../testing/harness.ts';
import { IngestLimits } from './ingest.guard.ts';

const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

let uid = 0;
const nextId = (p: string) => `${p}-${String(++uid).padStart(8, '0')}`;

function makeBatch(patch: Partial<EventBatch> = {}, now = Date.now()): EventBatch {
  return {
    batch_id: nextId('batch'),
    sent_at: now,
    sdk: { name: '@app/web', version: '0.0.0' },
    session_id: 'sess-0001-aaaa',
    anon_id: 'anon-0001-aaaa',
    user_id: null,
    events: [
      {
        id: nextId('evt'),
        type: 'pageview',
        ts: now - 100,
        url: 'https://shop.test/products/42?token=secret&ref=ad#top',
        props: {},
      },
    ],
    ...patch,
  };
}

interface SendOptions {
  key?: string | null;
  origin?: string;
  ua?: string | null;
  body?: BodyInit;
  headers?: Record<string, string>;
  query?: string;
}

describe('POST /v1/e', () => {
  let h: Harness;
  let project: CreatedProject;

  async function setup(
    options: Parameters<typeof makeHarness>[0] = {},
    projectBody: Record<string, unknown> = {},
  ) {
    h = makeHarness(options);
    await h.login();
    project = await json<CreatedProject>(
      await h.post('/api/projects', { name: 'Shop', ...projectBody }),
    );
  }

  const send = (batch: unknown, o: SendOptions = {}) => {
    const headers: Record<string, string> = { 'content-type': 'application/json', ...o.headers };
    if (o.key !== null) headers['x-project-key'] = o.key ?? project.publicKey;
    if (o.origin) headers.origin = o.origin;
    if (o.ua !== null) headers['user-agent'] = o.ua ?? CHROME;
    return h.app.request(`/v1/e${o.query ?? ''}`, {
      method: 'POST',
      headers,
      body: o.body ?? JSON.stringify(batch),
      duplex: 'half', // required by undici when the body is a stream
    } as RequestInit);
  };

  const rows = () => {
    const { db } = h.db();
    return {
      visitors: db.select().from(visitors).all(),
      sessions: db.select().from(sessions).all(),
      events: db.select().from(events).all(),
    };
  };

  afterEach(async () => {
    await h.close();
  });

  it('stores a visitor, a session and the event, answers 202 with no body', async () => {
    await setup();
    const res = await send(makeBatch());
    expect(res.status).toBe(202);
    expect(await res.text()).toBe('');

    const { visitors: v, sessions: s, events: e } = rows();
    expect(v).toHaveLength(1);
    expect(s).toHaveLength(1);
    expect(e).toHaveLength(1);
    expect(s[0]).toMatchObject({
      projectId: project.id,
      pageviews: 1,
      entryRoute: '/products/:id',
      exitRoute: '/products/:id',
      device: 'desktop',
      browser: 'Chrome',
      os: 'Windows',
    });
    expect(e[0]?.route).toBe('/products/:id');
  });

  it('never stores query values or the hash from a url', async () => {
    await setup();
    await send(makeBatch());
    expect(rows().events[0]?.url).toBe('https://shop.test/products/42?token&ref');
  });

  it('is idempotent: the same batch twice stores and counts once', async () => {
    await setup();
    const batch = makeBatch();
    expect((await send(batch)).status).toBe(202);
    expect((await send(batch)).status).toBe(202);
    const r = rows();
    expect(r.events).toHaveLength(1);
    expect(r.sessions[0]?.pageviews).toBe(1);
  });

  it('accumulates a session across batches and tracks duration and exit route', async () => {
    await setup();
    const now = Date.now();
    const at = (ts: number, type: 'pageview' | 'custom', path: string) => ({
      id: nextId('evt'),
      type,
      ts,
      url: `https://shop.test${path}`,
      props: {},
    });
    await send(makeBatch({ events: [at(now - 5000, 'pageview', '/products/42')] }, now));
    await send(
      makeBatch({ events: [at(now - 100, 'pageview', '/cart'), at(now, 'custom', '/cart')] }, now),
    );
    const s = rows().sessions[0]!;
    expect(rows().sessions).toHaveLength(1);
    expect(s.pageviews).toBe(2);
    expect(s.entryRoute).toBe('/products/:id');
    expect(s.exitRoute).toBe('/cart');
    // The server clock moves between the two sends, so allow a few ms of skew correction.
    expect(Math.abs(s.durationMs - 5000)).toBeLessThan(100);
  });

  it('shifts timestamps by the client clock skew', async () => {
    await setup();
    const clientNow = Date.now() - 3_600_000; // the client clock is one hour behind
    await send(makeBatch({}, clientNow));
    const ts = rows().events[0]!.ts;
    expect(Math.abs(ts - (Date.now() - 100))).toBeLessThan(2000);
  });

  it('merges identify into the visitor and groups other devices under the same user', async () => {
    await setup();
    const now = Date.now();
    await send(
      makeBatch({
        user_id: 'u-1',
        events: [
          {
            id: nextId('evt'),
            type: 'identify',
            ts: now,
            url: 'https://shop.test/',
            props: { userId: 'u-1', traits: { plan: 'pro' } },
          },
        ],
      }),
    );
    await send(
      makeBatch({ anon_id: 'anon-0002-bbbb', session_id: 'sess-0002-bbbb', user_id: 'u-1' }),
    );
    const v = rows().visitors;
    expect(v).toHaveLength(2);
    expect(v.every((x) => x.userId === 'u-1')).toBe(true);
    expect(v.find((x) => x.anonId === 'anon-0001-aaaa')?.traits).toEqual({ plan: 'pro' });
  });

  it('keeps sessions of different projects apart even with the same session id', async () => {
    await setup();
    const other = await json<CreatedProject>(await h.post('/api/projects', { name: 'Other' }));
    await send(makeBatch());
    await send(makeBatch(), { key: other.publicKey });
    expect(rows().sessions).toHaveLength(2);
    expect(new Set(rows().sessions.map((s) => s.projectId)).size).toBe(2);
  });

  describe('credentials and CORS', () => {
    it('rejects a missing or unknown key with 401, and accepts ?key= for sendBeacon', async () => {
      await setup();
      expect((await send(makeBatch(), { key: null })).status).toBe(401);
      expect((await send(makeBatch(), { key: 'pk_nope' })).status).toBe(401);
      expect(
        (await send(makeBatch(), { key: null, query: `?key=${project.publicKey}` })).status,
      ).toBe(202);
    });

    it('echoes only allowed origins, and refuses the others with 403', async () => {
      await setup({}, { allowedOrigins: ['https://shop.test'] });
      const ok = await send(makeBatch(), { origin: 'https://shop.test' });
      expect(ok.status).toBe(202);
      expect(ok.headers.get('access-control-allow-origin')).toBe('https://shop.test');
      const bad = await send(makeBatch(), { origin: 'https://evil.test' });
      expect(bad.status).toBe(403);
      expect(bad.headers.get('access-control-allow-origin')).toBeNull();
      expect(rows().events).toHaveLength(1);
    });

    it('an empty allow-list accepts any origin', async () => {
      await setup();
      const res = await send(makeBatch(), { origin: 'https://anything.test' });
      expect(res.status).toBe(202);
      expect(res.headers.get('access-control-allow-origin')).toBe('https://anything.test');
    });

    it('answers the CORS preflight', async () => {
      await setup();
      const res = await h.app.request('/v1/e', {
        method: 'OPTIONS',
        headers: { origin: 'https://shop.test', 'access-control-request-method': 'POST' },
      });
      expect(res.status).toBe(204);
      expect(res.headers.get('access-control-allow-origin')).toBe('https://shop.test');
      expect(res.headers.get('access-control-allow-headers')).toContain('x-project-key');
    });
  });

  describe('input limits (the body is hostile)', () => {
    it('accepts a gzip body', async () => {
      await setup();
      const res = await send(null, {
        body: gzipSync(JSON.stringify(makeBatch())),
        headers: { 'content-encoding': 'gzip' },
      });
      expect(res.status).toBe(202);
      expect(rows().events).toHaveLength(1);
    });

    it('rejects a zip bomb: tiny on the wire, huge when inflated', async () => {
      await setup();
      const bomb = gzipSync(Buffer.alloc(8 * 1024 * 1024, 0x20)); // 8 MB of spaces
      expect(bomb.byteLength).toBeLessThan(20_000);
      const res = await send(null, { body: bomb, headers: { 'content-encoding': 'gzip' } });
      expect(res.status).toBe(413);
      expect(rows().events).toHaveLength(0);
    });

    it('rejects a body over 512 KB, with or without a content-length', async () => {
      await setup();
      const big = 'x'.repeat(600 * 1024);
      const res = await send(null, { body: big });
      expect(res.status).toBe(413);
      const streamed = await send(null, {
        body: new ReadableStream({
          start(c) {
            c.enqueue(new TextEncoder().encode(big));
            c.close();
          },
        }),
        headers: { 'content-length': '10' },
      });
      expect(streamed.status).toBe(413);
    });

    it('rejects bad gzip, unknown encodings, bad JSON and schema violations with 400', async () => {
      await setup();
      expect(
        (await send(null, { body: 'not gzip', headers: { 'content-encoding': 'gzip' } })).status,
      ).toBe(400);
      expect((await send(null, { body: '{}', headers: { 'content-encoding': 'br' } })).status).toBe(
        400,
      );
      expect((await send(null, { body: '{not json' })).status).toBe(400);
      const invalid = await send({ batch_id: 'x' });
      expect(invalid.status).toBe(400);
      expect((await json<{ error: { code: string } }>(invalid)).error.code).toBe(
        'validation_failed',
      );
      expect((await send(makeBatch({ events: [] }))).status).toBe(400);
    });

    it('caps oversized props instead of storing them', async () => {
      await setup();
      const batch = makeBatch();
      batch.events[0]!.props = { blob: 'y'.repeat(20_000) };
      await send(batch);
      expect(rows().events[0]?.props).toEqual({ _truncated: true });
    });

    it('uses parameterized queries: SQL in ids and traits is stored as text, nothing breaks', async () => {
      await setup();
      const evil = "x'); DROP TABLE events;--";
      const res = await send(makeBatch({ anon_id: evil + 'padding', user_id: evil }));
      expect(res.status).toBe(202);
      expect(rows().visitors[0]?.userId).toBe(evil);
      expect(rows().events).toHaveLength(1);
    });
  });

  describe('bots', () => {
    it('drops bots and headless browsers silently, but still answers 202', async () => {
      await setup();
      for (const ua of ['Googlebot/2.1', 'Mozilla/5.0 HeadlessChrome/130.0', null]) {
        expect((await send(makeBatch(), { ua })).status).toBe(202);
      }
      expect(rows().events).toHaveLength(0);
    });

    it('INGEST_ALLOW_BOTS=true keeps them (for end-to-end tests)', async () => {
      await setup({ env: { INGEST_ALLOW_BOTS: 'true' } });
      await send(makeBatch(), { ua: 'Mozilla/5.0 HeadlessChrome/130.0' });
      expect(rows().events).toHaveLength(1);
    });
  });

  describe('rate limiting', () => {
    it('answers 429 with Retry-After once a key is over its limit', async () => {
      await setup({
        overrides: [
          override(IngestLimits, {
            perIp: new RateLimiter(1000, 60_000),
            perKey: new RateLimiter(2, 60_000),
          }),
        ],
      });
      expect((await send(makeBatch())).status).toBe(202);
      expect((await send(makeBatch())).status).toBe(202);
      const limited = await send(makeBatch());
      expect(limited.status).toBe(429);
      expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
    });

    it('limits per caller before touching the database', async () => {
      await setup({
        overrides: [
          override(IngestLimits, {
            perIp: new RateLimiter(1, 60_000),
            perKey: new RateLimiter(1000, 60_000),
          }),
        ],
      });
      expect((await send(makeBatch())).status).toBe(202);
      expect((await send(makeBatch(), { key: 'pk_unknown' })).status).toBe(429);
    });
  });

  it('counts: db has exactly the rows stored', async () => {
    await setup();
    await send(makeBatch());
    const { db } = h.db();
    const [n] = db
      .select({ n: count() })
      .from(events)
      .where(eq(events.projectId, project.id))
      .all();
    expect(n?.n).toBe(1);
  });
});
