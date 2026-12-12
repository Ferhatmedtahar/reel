import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import {
  REPLAY_LEAD_IN_MS,
  replayOffsetFor,
  type CreatedProject,
  type ReplayManifest,
  type SessionDetail,
  type TimelineItem,
} from '@app/shared';
import { ingest, json, makeHarness, type Harness } from '../../testing/harness.ts';

const SID = 'sess-replay-aaaa';

describe('replay', () => {
  let h: Harness;
  let project: CreatedProject;
  const fullId = () => `${project.id}:${SID}`;

  async function setup(env: Record<string, string> = {}) {
    h = makeHarness({ env });
    await h.login();
    project = await json<CreatedProject>(await h.post('/api/projects', { name: 'Shop' }));
  }
  afterEach(() => h?.close());

  const snapshot = (ts: number) => ({ type: 2, timestamp: ts, data: { node: { id: 1 } } });
  const mouse = (ts: number) => ({ type: 3, timestamp: ts, data: { source: 1 } });

  function chunk(
    seq: number,
    events: object[],
    patch: Record<string, unknown> = {},
    now = Date.now(),
  ) {
    return {
      batch_id: `rb-${seq}-${Math.random().toString(36).slice(2)}`,
      session_id: SID,
      anon_id: 'anon-replay-aaaa',
      sent_at: now,
      seq,
      events,
      ...patch,
    };
  }
  const send = (
    body: unknown,
    o: { key?: string | null; gzip?: boolean; origin?: string } = {},
  ) => {
    const raw = JSON.stringify(body);
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (o.key !== null) headers['x-project-key'] = o.key ?? project.publicKey;
    if (o.origin) headers.origin = o.origin;
    if (o.gzip) headers['content-encoding'] = 'gzip';
    return Promise.resolve(
      h.app.request('/v1/r', {
        method: 'POST',
        headers,
        body: o.gzip ? gzipSync(raw) : raw,
      }),
    );
  };
  const startSession = (ts = Date.now() - 5000) =>
    ingest(h, project.publicKey, {
      session: SID,
      anon: 'anon-replay-aaaa',
      events: [{ ts, path: '/' }],
    });

  it('stores a chunk, lists it, and serves the bytes back as gzip', async () => {
    await setup();
    const now = Date.now();
    await startSession(now - 4000);
    const events = [snapshot(now - 3000), mouse(now - 2000), mouse(now - 1000)];
    expect((await send(chunk(0, events, {}, now))).status).toBe(202);

    const manifest = await json<ReplayManifest>(await h.get(`/api/sessions/${fullId()}/replay`));
    expect(manifest.available).toBe(true);
    expect(manifest.chunks).toHaveLength(1);
    expect(manifest.chunks[0]).toMatchObject({ seq: 0, eventCount: 3, hasSnapshot: true });
    expect(Math.abs(manifest.firstTs! - (now - 3000))).toBeLessThan(200);

    const res = await h.get(`/api/sessions/${fullId()}/replay/0`);
    expect(res.headers.get('content-encoding')).toBe('gzip');
    const stored = JSON.parse(gunzipSync(Buffer.from(await res.arrayBuffer())).toString());
    expect(stored).toHaveLength(3);
  });

  it('is idempotent by (session, seq): a retried chunk changes nothing', async () => {
    await setup();
    const now = Date.now();
    await startSession(now - 4000);
    const body = chunk(0, [snapshot(now - 3000), mouse(now - 2900)], {}, now);
    await send(body);
    await send({ ...body, batch_id: 'rb-retry' });
    const detail = await json<SessionDetail>(await h.get(`/api/sessions/${fullId()}`));
    const manifest = await json<ReplayManifest>(await h.get(`/api/sessions/${fullId()}/replay`));
    expect(manifest.chunks).toHaveLength(1);
    expect(detail.replayBytes).toBe(manifest.chunks[0]!.bytes);
    expect(detail.hasReplay).toBe(true);
  });

  it('corrects clock skew so recording time lines up with event time', async () => {
    await setup();
    const now = Date.now();
    await startSession(now - 4000);
    const skew = 3_600_000; // the visitor's clock is one hour fast
    await send(
      chunk(
        0,
        [snapshot(now + skew - 3000), mouse(now + skew - 2000)],
        { sent_at: now + skew },
        now,
      ),
    );
    const manifest = await json<ReplayManifest>(await h.get(`/api/sessions/${fullId()}/replay`));
    expect(Math.abs(manifest.firstTs! - (now - 3000))).toBeLessThan(200);
  });

  it('refuses a chunk for a session that has no events yet (404) so the SDK retries', async () => {
    await setup();
    expect((await send(chunk(0, [snapshot(Date.now())]))).status).toBe(404);
  });

  it('cannot write into another project’s session', async () => {
    await setup();
    await startSession();
    const other = await json<CreatedProject>(await h.post('/api/projects', { name: 'Other' }));
    expect((await send(chunk(0, [snapshot(Date.now())]), { key: other.publicKey })).status).toBe(
      404,
    );
  });

  it('guards like events: unknown key 401, disallowed origin 403, bad body 400', async () => {
    await setup();
    await startSession();
    expect((await send(chunk(0, [snapshot(Date.now())]), { key: 'pk_nope' })).status).toBe(401);
    expect((await send({ nope: true })).status).toBe(400);
    expect((await send(chunk(0, []))).status).toBe(400);
    const strict = await json<CreatedProject>(
      await h.post('/api/projects', { name: 'Strict', allowedOrigins: ['https://shop.test'] }),
    );
    const res = await send(chunk(0, [snapshot(Date.now())]), {
      key: strict.publicKey,
      origin: 'https://evil.test',
    });
    expect(res.status).toBe(403);
  });

  it('accepts a gzipped body and answers a CORS preflight', async () => {
    await setup();
    const now = Date.now();
    await startSession(now - 4000);
    expect((await send(chunk(0, [snapshot(now - 100)], {}, now), { gzip: true })).status).toBe(202);
    const pre = await h.app.request('/v1/r', {
      method: 'OPTIONS',
      headers: { origin: 'https://shop.test' },
    });
    expect(pre.status).toBe(204);
  });

  it('accepts but stores nothing once recording is switched off for the project', async () => {
    await setup();
    await startSession();
    await h.put(`/api/projects/${project.id}/recording`, { recordSessions: false });
    const res = await send(chunk(0, [{ type: 4, timestamp: Date.now(), data: {} }]));
    expect(res.status).toBe(202);
    expect(h.db().sqlite.prepare('select count(*) n from replay_chunks').get()).toEqual({ n: 0 });
  });

  it('rejects a body over the cap (413) and a zip bomb (413)', async () => {
    await setup();
    await startSession();
    const big = await Promise.resolve(
      h.app.request('/v1/r', {
        method: 'POST',
        headers: { 'x-project-key': project.publicKey, 'content-length': String(6 * 1024 * 1024) },
        body: '{}',
      }),
    );
    expect(big.status).toBe(413);
    const bomb = gzipSync(Buffer.alloc(30 * 1024 * 1024, 'a'));
    const res = await Promise.resolve(
      h.app.request('/v1/r', {
        method: 'POST',
        headers: { 'x-project-key': project.publicKey, 'content-encoding': 'gzip' },
        body: bomb,
      }),
    );
    expect(res.status).toBe(413);
  });

  it('stops accepting chunks once the per-session byte cap is reached', async () => {
    await setup({ REPLAY_MAX_BYTES_PER_SESSION: '200' });
    const now = Date.now();
    await startSession(now - 4000);
    const filler = Array.from({ length: 200 }, (_, i) => ({
      ...mouse(now - 3000 + i),
      pad: `${i}-${Math.random()}`,
    }));
    expect((await send(chunk(0, [snapshot(now - 3500), ...filler], {}, now))).status).toBe(202);
    expect((await send(chunk(1, [mouse(now - 100)], {}, now))).status).toBe(413);
  });

  it('keeps chunks in order and serves each by number', async () => {
    await setup();
    const now = Date.now();
    await startSession(now - 9000);
    await send(chunk(1, [mouse(now - 4000)], {}, now));
    await send(chunk(0, [snapshot(now - 8000), mouse(now - 7000)], {}, now));
    const manifest = await json<ReplayManifest>(await h.get(`/api/sessions/${fullId()}/replay`));
    expect(manifest.chunks.map((c) => c.seq)).toEqual([0, 1]);
    expect(manifest.chunks.map((c) => c.hasSnapshot)).toEqual([true, false]);
    expect((await h.get(`/api/sessions/${fullId()}/replay/7`)).status).toBe(404);
  });

  it('writes under a sanitized path inside DATA_DIR', async () => {
    await setup();
    const now = Date.now();
    await startSession(now - 4000);
    await send(chunk(0, [snapshot(now - 100)], {}, now));
    const day = new Date(now - 100).toISOString().slice(0, 10);
    expect(existsSync(join(h.dir, 'replay', project.id, day))).toBe(true);
    const row = h.db().sqlite.prepare('select storage_key k from replay_chunks').get() as {
      k: string;
    };
    const raw = readFileSync(join(h.dir, 'replay', row.k));
    expect(raw.byteLength).toBeGreaterThan(0);
  });

  it('requires a logged-in admin to read recordings', async () => {
    await setup();
    await startSession();
    h.clearCookie();
    expect((await h.get(`/api/sessions/${fullId()}/replay`)).status).toBe(401);
    expect((await h.get(`/api/sessions/${fullId()}/replay/0`)).status).toBe(401);
  });

  describe('sessions api', () => {
    it('lists sessions newest first with replay and error flags, and filters', async () => {
      await setup();
      const now = Date.now();
      await ingest(h, project.publicKey, {
        session: 'a-session-1111',
        anon: 'anon-aaaa-1',
        events: [{ ts: now - 9000 }],
      });
      await ingest(h, project.publicKey, {
        session: 'b-session-2222',
        anon: 'anon-bbbb-2',
        events: [{ ts: now - 5000 }, { type: 'error', ts: now - 4000, props: { message: 'boom' } }],
      });
      const q = `projectId=${project.id}&from=${now - 100_000}&to=${now + 1000}`;
      const all = await json<{ items: { id: string; errors: number }[] }>(
        await h.get(`/api/sessions?${q}`),
      );
      expect(all.items.map((s) => s.id)).toEqual([
        `${project.id}:b-session-2222`,
        `${project.id}:a-session-1111`,
      ]);
      const errored = await json<{ items: unknown[] }>(
        await h.get(`/api/sessions?${q}&hasErrors=true`),
      );
      expect(errored.items).toHaveLength(1);
      const none = await json<{ items: unknown[] }>(
        await h.get(`/api/sessions?${q}&hasReplay=true`),
      );
      expect(none.items).toHaveLength(0);
    });

    it('paginates by cursor without repeating or skipping', async () => {
      await setup();
      const now = Date.now();
      for (let i = 0; i < 5; i++) {
        await ingest(h, project.publicKey, {
          session: `page-session-${i}`,
          anon: `anon-page-${i}`,
          events: [{ ts: now - 10_000 + i * 100 }],
        });
      }
      const q = `projectId=${project.id}&from=${now - 100_000}&to=${now + 1000}&limit=2`;
      const seen: string[] = [];
      let cursor: string | null = null;
      for (let guard = 0; guard < 5; guard++) {
        const page: { items: { id: string }[]; nextCursor: string | null } = await json<{
          items: { id: string }[];
          nextCursor: string | null;
        }>(await h.get(`/api/sessions?${q}${cursor ? `&cursor=${cursor}` : ''}`));
        seen.push(...page.items.map((s) => s.id));
        cursor = page.nextCursor;
        if (!cursor) break;
      }
      expect(seen).toHaveLength(5);
      expect(new Set(seen).size).toBe(5);
    });

    it('builds a bounded timeline with the issue id on errors and only failed requests', async () => {
      await setup();
      const now = Date.now();
      await ingest(h, project.publicKey, {
        session: SID,
        anon: 'anon-replay-aaaa',
        events: [
          { ts: now - 9000, path: '/' },
          {
            type: 'request',
            ts: now - 8000,
            props: { method: 'GET', target: '/api/ok', status: 200, duration_ms: 5 },
          },
          {
            type: 'request',
            ts: now - 7000,
            props: { method: 'POST', target: '/api/cart', status: 500, duration_ms: 5 },
          },
          {
            type: 'error',
            ts: now - 6000,
            props: { name: 'TypeError', message: 'x is undefined', stack: '' },
          },
          { type: 'rage_click', ts: now - 5000 },
        ],
      });
      const tl = await json<{ items: TimelineItem[] }>(
        await h.get(`/api/sessions/${fullId()}/timeline`),
      );
      expect(tl.items.map((i) => i.kind)).toEqual(['pageview', 'request', 'error', 'rage_click']);
      expect(tl.items[1]!.label).toBe('POST /api/cart 500');
      expect(tl.items[2]!.issueId).toBeTruthy();
      expect((await h.get('/api/sessions/nope/timeline')).status).toBe(404);
    });
  });

  it('an error alert links to the session at the moment of the error', async () => {
    // covered in errors.test.ts; here we only check the helper that turns it into a seek position
    expect(replayOffsetFor(10_000, 4_000)).toBe(6000 - REPLAY_LEAD_IN_MS);
    expect(replayOffsetFor(4_500, 4_000)).toBe(0);
    expect(replayOffsetFor(4_500, null)).toBe(0);
  });
});
