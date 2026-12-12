import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CreatedProject, EraseResult, RetentionResult } from '@app/shared';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import {
  adminUsers,
  apiTokens,
  events,
  replayChunks,
  sessions,
  visitors,
} from '../../database/schema.ts';
import { PrivacyService } from './privacy.service.ts';
import {
  ingest,
  insertSession,
  json,
  loggedIn,
  makeHarness,
  type Harness,
} from '../../testing/harness.ts';

const DAY = 86_400_000;

describe('privacy: erase one person', () => {
  let h: Harness;
  let project: CreatedProject;
  const now = Date.now();

  beforeEach(async () => {
    h = await loggedIn();
    project = await json<CreatedProject>(await h.post('/api/projects', { name: 'Shop' }));
  });
  afterEach(async () => {
    await h.close();
  });

  /** u-1 on a laptop and a phone, an anonymous visitor, and u-2. */
  async function seed() {
    const t = now - 3_600_000;
    await ingest(h, project.publicKey, {
      anon: 'anon-laptop-1',
      session: 'sess-laptop-1',
      user: 'u-1',
      events: [
        { ts: t, path: '/' },
        { type: 'error', ts: t + 1500, path: '/products/7' },
      ],
    });
    await ingest(h, project.publicKey, {
      anon: 'anon-phone-0001',
      session: 'sess-phone-0001',
      user: 'u-1',
      events: [{ ts: t + 60_000, path: '/products/9' }],
    });
    await ingest(h, project.publicKey, {
      anon: 'anon-visitor-2',
      session: 'sess-visitor-02',
      events: [{ ts: t + 120_000, path: '/pricing' }],
    });
    await ingest(h, project.publicKey, {
      anon: 'anon-user2-0001',
      session: 'sess-user2-0001',
      user: 'u-2',
      events: [{ ts: t + 180_000, path: '/' }],
    });
  }

  const erase = (query: string) => h.del(`/api/privacy/people?${query}`);
  const projectVisitors = () =>
    h
      .db()
      .db.select({ anon: visitors.anonId, user: visitors.userId })
      .from(visitors)
      .where(eq(visitors.projectId, project.id))
      .all();

  it('erases every visitor of a user id and keeps everyone else', async () => {
    await seed();
    const res = await erase(`projectId=${project.id}&userId=u-1`);
    expect(res.status).toBe(200);
    const result = await json<EraseResult>(res);
    expect(result.visitors).toBe(2);
    expect(result.sessions).toBe(2);
    expect(result.events).toBeGreaterThan(0);
    expect(result.errorOccurrences).toBe(1);

    const left = projectVisitors()
      .map((v) => v.anon)
      .sort();
    expect(left).toEqual(['anon-user2-0001', 'anon-visitor-2']);
    expect(
      h
        .db()
        .db.select()
        .from(sessions)
        .all()
        .map((s) => s.id.split(':').pop())
        .sort(),
    ).toEqual(['sess-user2-0001', 'sess-visitor-02']);
  });

  it('erases one anonymous visitor only', async () => {
    await seed();
    const result = await json<EraseResult>(
      await erase(`projectId=${project.id}&anonId=anon-visitor-2`),
    );
    expect(result.visitors).toBe(1);
    expect(result.sessions).toBe(1);
    expect(projectVisitors().map((v) => v.anon)).toContain('anon-laptop-1');
    expect(projectVisitors().map((v) => v.anon)).not.toContain('anon-visitor-2');
  });

  it('a second erase of the same person removes nothing', async () => {
    await seed();
    await erase(`projectId=${project.id}&userId=u-1`);
    const again = await json<EraseResult>(await erase(`projectId=${project.id}&userId=u-1`));
    expect(again).toEqual({
      visitors: 0,
      sessions: 0,
      events: 0,
      requests: 0,
      logs: 0,
      errorOccurrences: 0,
      replayChunks: 0,
      replayFiles: 0,
      pins: 0,
    });
  });

  it('removes the recording files of the erased sessions', async () => {
    const sessionId = insertSession(h, project.id, 7);
    const key = `${project.id}/2026-12-01/abc/0.json.gz`;
    const file = join(h.dir, 'replay', key);
    mkdirSync(join(h.dir, 'replay', project.id, '2026-12-01', 'abc'), { recursive: true });
    writeFileSync(file, 'chunk');
    h.db()
      .db.insert(replayChunks)
      .values({
        sessionId,
        seq: 0,
        projectId: project.id,
        firstTs: now,
        lastTs: now,
        eventCount: 1,
        hasSnapshot: true,
        bytes: 5,
        storageKey: key,
        createdAt: now,
      })
      .run();

    const result = await json<EraseResult>(await erase(`projectId=${project.id}&anonId=anon_7`));
    expect(result.replayChunks).toBe(1);
    expect(result.replayFiles).toBe(1);
    expect(existsSync(file)).toBe(false);
  });

  it('needs exactly one of userId or anonId', async () => {
    await seed();
    expect((await erase(`projectId=${project.id}`)).status).toBe(400);
    expect((await erase(`projectId=${project.id}&userId=u-1&anonId=x`)).status).toBe(400);
    expect(projectVisitors()).toHaveLength(4);
  });

  it('404 for an unknown project, 401 without a login', async () => {
    expect((await erase('projectId=nope&userId=u-1')).status).toBe(404);
    h.clearCookie();
    expect((await erase(`projectId=${project.id}&userId=u-1`)).status).toBe(401);
  });

  it('writes an audit row with counts and a hash, never the id', async () => {
    await seed();
    await erase(`projectId=${project.id}&userId=u-1`);
    const audit = await h.get('/api/privacy/audit');
    const text = await audit.text();
    expect(text).toContain('"kind":"erase"');
    expect(text).toContain('"actor":"admin@localhost"');
    expect(text).not.toContain('u-1');
  });
});

describe('privacy: retention', () => {
  let h: Harness;
  let project: CreatedProject;
  const now = Date.now();

  beforeEach(async () => {
    h = await loggedIn();
    project = await json<CreatedProject>(await h.post('/api/projects', { name: 'Shop' }));
  });
  afterEach(async () => {
    await h.close();
  });

  it('removes data past each window and keeps what is inside', async () => {
    // Old session (started in 1970): past both windows.
    const oldSession = insertSession(h, project.id, 1);
    const { db } = h.db();
    db.insert(events)
      .values({
        id: 'old-evt',
        projectId: project.id,
        sessionId: oldSession,
        visitorId: `v_${project.id}_1`,
        type: 'pageview',
        ts: 1,
        url: 'https://shop.test/',
        props: {},
      })
      .run();
    // Recent session with an old event (past the 90-day events window) and an old recording chunk
    // (past the 30-day replay window). The session itself stays.
    const recentSession = insertSession(h, project.id, 2);
    db.update(sessions).set({ startedAt: now }).where(eq(sessions.id, recentSession)).run();
    db.insert(events)
      .values({
        id: 'old-evt-2',
        projectId: project.id,
        sessionId: recentSession,
        visitorId: `v_${project.id}_2`,
        type: 'pageview',
        ts: now - 100 * DAY,
        url: 'https://shop.test/',
        props: {},
      })
      .run();
    const chunkKey = `${project.id}/old/recent/0.json.gz`;
    mkdirSync(join(h.dir, 'replay', project.id, 'old', 'recent'), { recursive: true });
    writeFileSync(join(h.dir, 'replay', chunkKey), 'old chunk');
    db.insert(replayChunks)
      .values({
        sessionId: recentSession,
        seq: 0,
        projectId: project.id,
        firstTs: now - 40 * DAY,
        lastTs: now - 40 * DAY,
        eventCount: 1,
        hasSnapshot: true,
        bytes: 9,
        storageKey: chunkKey,
        createdAt: now - 40 * DAY,
      })
      .run();

    const result: RetentionResult = await h.container.inject(PrivacyService).runRetention(now);

    expect(result.sessions).toBe(1);
    expect(result.visitors).toBe(1);
    expect(result.events).toBe(2);
    expect(result.replayChunks).toBe(1);
    expect(result.replayFiles).toBe(1);
    expect(existsSync(join(h.dir, 'replay', chunkKey))).toBe(false);

    const remaining = db
      .select({ id: sessions.id })
      .from(sessions)
      .all()
      .map((r) => r.id);
    expect(remaining).toEqual([recentSession]);
    expect(db.select({ id: events.id }).from(events).all()).toEqual([]);
  });

  it('is idempotent: a second pass finds nothing', async () => {
    const svc = h.container.inject(PrivacyService);
    insertSession(h, project.id, 3);
    await svc.runRetention(now);
    const again = await svc.runRetention(now);
    expect(Object.values(again).every((n) => n === 0)).toBe(true);
  });
});

describe('privacy: retention per project', () => {
  let h: Harness;
  const now = Date.now();
  beforeEach(async () => {
    h = await loggedIn();
  });
  afterEach(async () => {
    await h.close();
  });

  const startedDaysAgo = (projectId: string, n: number, days: number) => {
    const id = insertSession(h, projectId, n);
    h.db()
      .sqlite.prepare('update sessions set started_at = ? where id = ?')
      .run(now - days * DAY, id);
    h.db()
      .sqlite.prepare('update visitors set last_seen = ? where project_id = ?')
      .run(now - days * DAY, projectId);
    return id;
  };
  const keep = async (projectId: string, body: Record<string, unknown>) => {
    const res = await h.put(`/api/projects/${projectId}/recording`, body);
    expect(res.status).toBe(200);
  };
  const remaining = () =>
    h
      .db()
      .db.select({ id: sessions.id })
      .from(sessions)
      .all()
      .map((r) => r.id);

  it('a project with a shorter limit loses data sooner, the others follow the server setting', async () => {
    const a = await json<CreatedProject>(await h.post('/api/projects', { name: 'A' }));
    const b = await json<CreatedProject>(await h.post('/api/projects', { name: 'B' }));
    const sa = startedDaysAgo(a.id, 1, 20);
    const sb = startedDaysAgo(b.id, 1, 20);
    await keep(a.id, { retention: { eventsDays: 7 } });
    await h.container.inject(PrivacyService).runRetention(now);
    expect(remaining()).toEqual([sb]);
    expect(remaining()).not.toContain(sa);
  });

  it('a project with a longer limit keeps data the server setting would delete', async () => {
    const a = await json<CreatedProject>(await h.post('/api/projects', { name: 'A' }));
    const b = await json<CreatedProject>(await h.post('/api/projects', { name: 'B' }));
    const sa = startedDaysAgo(a.id, 1, 200);
    startedDaysAgo(b.id, 1, 200);
    await keep(a.id, { retention: { eventsDays: 365 } });
    await h.container.inject(PrivacyService).runRetention(now);
    expect(remaining()).toEqual([sa]);
  });

  it('refuses a limit that is not a whole number of days', async () => {
    const a = await json<CreatedProject>(await h.post('/api/projects', { name: 'A' }));
    expect(
      (await h.put(`/api/projects/${a.id}/recording`, { retention: { eventsDays: 0 } })).status,
    ).toBe(400);
  });
});

describe('privacy: password change revokes AI tokens', () => {
  const dir = join(tmpdir(), `privacy-rotate-${Date.now()}`);
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('revokes on the first boot with a new password, not again on the next', async () => {
    const first = makeHarness({ dataDir: dir, password: 'first-password-123' });
    await first.login('first-password-123');
    const adminId = first.db().db.select().from(adminUsers).get()!.id;
    first
      .db()
      .db.insert(apiTokens)
      .values({
        id: 'tok-1',
        tokenHash: 'hash-1',
        kind: 'pat',
        name: 'laptop',
        adminId,
        projectIds: [],
        scope: 'mcp:read',
        createdAt: Date.now(),
        expiresAt: Date.now() + DAY,
      })
      .run();
    await first.close();

    const second = makeHarness({ dataDir: dir, password: 'second-password-456' });
    const token = second.db().db.select().from(apiTokens).where(eq(apiTokens.id, 'tok-1')).get();
    expect(token?.revokedAt).not.toBeNull();
    await second.login('second-password-456');
    const audit = await (await second.get('/api/privacy/audit')).text();
    expect(audit).toContain('"kind":"ai_tokens_revoked"');
    await second.close();

    const third = makeHarness({ dataDir: dir, password: 'second-password-456' });
    await third.login('second-password-456');
    const count =
      (await (await third.get('/api/privacy/audit')).text()).split('ai_tokens_revoked').length - 1;
    expect(count).toBe(1);
    await third.close();
  });
});
