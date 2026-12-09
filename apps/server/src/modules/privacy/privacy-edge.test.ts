import type { CreatedProject, EraseResult, RetentionResult } from '@app/shared';
import { count, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import {
  adminUsers,
  errorOccurrences,
  events,
  issues,
  logs,
  oauthClients,
  oauthCodes,
  pins,
  requests,
  sessions,
  visitors,
} from '../../database/schema.ts';
import { json, loggedIn, makeHarness, type Harness } from '../../testing/harness.ts';
import { PrivacyService } from './privacy.service.ts';

const DAY = 86_400_000;
const NOW = Date.now();

function setup() {
  let h: Harness;
  let project: CreatedProject;
  beforeEach(async () => {
    h = await loggedIn();
    project = await json<CreatedProject>(await h.post('/api/projects', { name: 'Shop' }));
  });
  afterEach(async () => {
    await h.close();
  });
  const db = () => h.db().db;

  /** A visitor with one session, inserted directly so the test controls every column. */
  const person = (
    projectId: string,
    key: string,
    o: { userId?: string | null; startedAt?: number } = {},
  ) => {
    const visitorId = `v-${projectId}-${key}`;
    const sessionId = `s-${projectId}-${key}`;
    db()
      .insert(visitors)
      .values({
        id: visitorId,
        projectId,
        anonId: `anon-${key}`,
        userId: o.userId ?? null,
        firstSeen: NOW,
        lastSeen: NOW,
      })
      .run();
    db()
      .insert(sessions)
      .values({ id: sessionId, projectId, visitorId, startedAt: o.startedAt ?? NOW })
      .run();
    return { visitorId, sessionId };
  };
  const retention = (): Promise<RetentionResult> =>
    h.container.inject(PrivacyService).runRetention(NOW);
  return {
    get h() {
      return h;
    },
    get project() {
      return project;
    },
    db,
    person,
    retention,
    erase: (query: string) => h.del(`/api/privacy/people?${query}`),
  };
}

describe('erase: everything linked to the person goes, nothing else', () => {
  const t = setup();

  it('removes backend rows linked by trace id, keeps unrelated backend rows', async () => {
    const { sessionId, visitorId } = t.person(t.project.id, 'a', { userId: 'u-a' });
    const other = t.person(t.project.id, 'b', { userId: 'u-b' });
    const db = t.db();
    // The person's browser request carries trace T1; their backend work reports the same trace.
    db.insert(requests)
      .values([
        {
          id: 'r-browser',
          projectId: t.project.id,
          sessionId,
          traceId: 'T1',
          source: 'browser',
          method: 'GET',
          route: '/api/x',
          status: 500,
          ts: NOW,
        },
        {
          id: 'r-server',
          projectId: t.project.id,
          sessionId: null,
          traceId: 'T1',
          source: 'server',
          method: 'GET',
          route: '/api/x',
          status: 500,
          ts: NOW,
        },
        {
          id: 'r-other',
          projectId: t.project.id,
          sessionId: null,
          traceId: 'T2',
          source: 'server',
          method: 'GET',
          route: '/api/y',
          status: 500,
          ts: NOW,
        },
      ])
      .run();
    db.insert(logs)
      .values([
        {
          id: 'l-server',
          projectId: t.project.id,
          sessionId: null,
          traceId: 'T1',
          source: 'server',
          level: 'error',
          message: 'failed for jane',
          ts: NOW,
        },
        {
          id: 'l-other',
          projectId: t.project.id,
          sessionId: null,
          traceId: 'T2',
          source: 'server',
          level: 'error',
          message: 'other',
          ts: NOW,
        },
      ])
      .run();
    db.insert(issues)
      .values({
        id: 'i1',
        projectId: t.project.id,
        fingerprint: 'fp',
        title: 'Boom',
        firstSeen: NOW,
        lastSeen: NOW,
        count: 2,
      })
      .run();
    db.insert(errorOccurrences)
      .values([
        {
          id: 'e-server',
          issueId: 'i1',
          sessionId: null,
          visitorId: null,
          traceId: 'T1',
          source: 'server',
          ts: NOW,
          message: 'boom jane',
        },
        {
          id: 'e-other',
          issueId: 'i1',
          sessionId: null,
          visitorId: null,
          traceId: 'T2',
          source: 'server',
          ts: NOW,
          message: 'boom other',
        },
      ])
      .run();

    const res = await json<EraseResult>(await t.erase(`projectId=${t.project.id}&userId=u-a`));
    expect(res.visitors).toBe(1);
    expect(res.requests).toBe(2); // the browser row and its backend twin
    expect(res.logs).toBe(1);
    expect(res.errorOccurrences).toBe(1);

    const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort();
    expect(ids(db.select({ id: requests.id }).from(requests).all())).toEqual(['r-other']);
    expect(ids(db.select({ id: logs.id }).from(logs).all())).toEqual(['l-other']);
    expect(ids(db.select({ id: errorOccurrences.id }).from(errorOccurrences).all())).toEqual([
      'e-other',
    ]);
    expect(
      db
        .select({ id: visitors.id })
        .from(visitors)
        .all()
        .map((v) => v.id),
    ).toEqual([other.visitorId]);
    expect(visitorId).toBeTruthy();
  });

  it('removes admin pins that point at the erased person', async () => {
    const { sessionId, visitorId } = t.person(t.project.id, 'a', { userId: 'u-a' });
    const keep = t.person(t.project.id, 'b', { userId: 'u-b' });
    const db = t.db();
    const adminId = db.select().from(adminUsers).get()!.id;
    const pin = (id: string, kind: 'session' | 'user', refId: string) => ({
      id,
      adminId,
      kind,
      refId,
      note: 'follow up with jane',
      createdAt: NOW,
    });
    db.insert(pins)
      .values([
        pin('p1', 'session', sessionId),
        pin('p2', 'user', visitorId),
        pin('p3', 'session', keep.sessionId),
        pin('p4', 'user', keep.visitorId),
      ])
      .run();
    await t.erase(`projectId=${t.project.id}&userId=u-a`);
    expect(
      db
        .select({ id: pins.id })
        .from(pins)
        .all()
        .map((p) => p.id)
        .sort(),
    ).toEqual(['p3', 'p4']);
  });

  it('does not touch another project that has the same user id', async () => {
    const second = await json<CreatedProject>(await t.h.post('/api/projects', { name: 'Blog' }));
    t.person(t.project.id, 'a', { userId: 'same-user' });
    t.person(second.id, 'z', { userId: 'same-user' });
    const res = await json<EraseResult>(
      await t.erase(`projectId=${t.project.id}&userId=same-user`),
    );
    expect(res.visitors).toBe(1);
    const left = t.db().select({ p: visitors.projectId }).from(visitors).all();
    expect(left).toEqual([{ p: second.id }]);
  });

  it('handles a person with more rows than one slice (1,200 devices)', async () => {
    const db = t.db();
    const rows = Array.from({ length: 1200 }, (_, i) => ({
      id: `bulk-v-${i}`,
      projectId: t.project.id,
      anonId: `bulk-anon-${i}`,
      userId: 'bulk-user',
      firstSeen: NOW,
      lastSeen: NOW,
    }));
    for (let i = 0; i < rows.length; i += 200)
      db.insert(visitors)
        .values(rows.slice(i, i + 200))
        .run();
    const sess = rows.map((r, i) => ({
      id: `bulk-s-${i}`,
      projectId: t.project.id,
      visitorId: r.id,
      startedAt: NOW,
    }));
    for (let i = 0; i < sess.length; i += 200)
      db.insert(sessions)
        .values(sess.slice(i, i + 200))
        .run();

    const res = await json<EraseResult>(
      await t.erase(`projectId=${t.project.id}&userId=bulk-user`),
    );
    expect(res.visitors).toBe(1200);
    expect(res.sessions).toBe(1200);
    expect(db.select({ n: count() }).from(visitors).get()?.n).toBe(0);
  });
});

describe('erase: hostile and odd input', () => {
  const t = setup();

  it.each([
    ['empty user id', 'userId='],
    ['empty both', 'userId=&anonId='],
    ['two user ids', 'userId=a&userId=b'],
    ['id over 256 chars', `userId=${'x'.repeat(257)}`],
  ])('%s is a 400, not a 500', async (_name, q) => {
    const res = await t.erase(`projectId=${t.project.id}&${q}`);
    expect(res.status).toBe(400);
  });

  it('missing projectId is a 400', async () => {
    expect((await t.erase('userId=a')).status).toBe(400);
  });

  it('SQL-looking and unicode ids are plain strings: no match, no error, nothing deleted', async () => {
    t.person(t.project.id, 'a', { userId: 'u-a' });
    for (const id of ["' OR '1'='1", 'u-a; DROP TABLE visitors;--', 'ü-日本語-🔥', '%', '_']) {
      const res = await t.erase(`projectId=${t.project.id}&userId=${encodeURIComponent(id)}`);
      expect(res.status).toBe(200);
      expect((await json<EraseResult>(res)).visitors).toBe(0);
    }
    expect(t.db().select({ n: count() }).from(visitors).get()?.n).toBe(1);
  });

  it('a request without the CSRF header is refused and deletes nothing', async () => {
    t.person(t.project.id, 'a', { userId: 'u-a' });
    const res = await t.h.del(`/api/privacy/people?projectId=${t.project.id}&userId=u-a`, {
      csrf: false,
    });
    expect(res.status).toBe(403);
    expect(t.db().select({ n: count() }).from(visitors).get()?.n).toBe(1);
  });

  it('is case sensitive: "U-A" does not erase "u-a"', async () => {
    t.person(t.project.id, 'a', { userId: 'u-a' });
    const res = await json<EraseResult>(await t.erase(`projectId=${t.project.id}&userId=U-A`));
    expect(res.visitors).toBe(0);
  });
});

describe('retention: every table, big batches, exact boundary', () => {
  const t = setup();

  it('sweeps requests, logs and error occurrences by age, keeps newer ones', async () => {
    const { sessionId } = t.person(t.project.id, 'a');
    const db = t.db();
    const old = NOW - 91 * DAY;
    const fresh = NOW - 89 * DAY;
    db.insert(requests)
      .values([
        {
          id: 'r-old',
          projectId: t.project.id,
          sessionId,
          source: 'browser',
          method: 'GET',
          route: '/',
          status: 200,
          ts: old,
        },
        {
          id: 'r-new',
          projectId: t.project.id,
          sessionId,
          source: 'browser',
          method: 'GET',
          route: '/',
          status: 200,
          ts: fresh,
        },
        {
          id: 'r-old-server',
          projectId: t.project.id,
          sessionId: null,
          source: 'server',
          method: 'GET',
          route: '/',
          status: 200,
          ts: old,
        },
      ])
      .run();
    db.insert(logs)
      .values([
        {
          id: 'l-old',
          projectId: t.project.id,
          sessionId: null,
          source: 'server',
          level: 'info',
          message: 'x',
          ts: old,
        },
        {
          id: 'l-new',
          projectId: t.project.id,
          sessionId: null,
          source: 'server',
          level: 'info',
          message: 'x',
          ts: fresh,
        },
      ])
      .run();
    db.insert(issues)
      .values({
        id: 'i1',
        projectId: t.project.id,
        fingerprint: 'f',
        title: 'T',
        firstSeen: old,
        lastSeen: fresh,
        count: 2,
      })
      .run();
    db.insert(errorOccurrences)
      .values([
        { id: 'e-old', issueId: 'i1', sessionId: null, ts: old, message: 'm', source: 'server' },
        { id: 'e-new', issueId: 'i1', sessionId: null, ts: fresh, message: 'm', source: 'server' },
      ])
      .run();

    const res = await t.retention();
    expect(res.requests).toBe(2);
    expect(res.logs).toBe(1);
    expect(res.errorOccurrences).toBe(1);
    expect(db.select({ id: requests.id }).from(requests).all()).toEqual([{ id: 'r-new' }]);
    expect(db.select({ id: logs.id }).from(logs).all()).toEqual([{ id: 'l-new' }]);
    expect(db.select({ id: errorOccurrences.id }).from(errorOccurrences).all()).toEqual([
      { id: 'e-new' },
    ]);
    expect(db.select({ id: issues.id }).from(issues).all()).toEqual([{ id: 'i1' }]);
  });

  it('removes an issue that is old and has no occurrences left, keeps one that still has some', async () => {
    const db = t.db();
    const old = NOW - 120 * DAY;
    db.insert(issues)
      .values([
        {
          id: 'i-empty',
          projectId: t.project.id,
          fingerprint: 'f1',
          title: 'gone',
          firstSeen: old,
          lastSeen: old,
          count: 1,
        },
        {
          id: 'i-live',
          projectId: t.project.id,
          fingerprint: 'f2',
          title: 'live',
          firstSeen: old,
          lastSeen: old,
          count: 1,
        },
      ])
      .run();
    db.insert(errorOccurrences)
      .values({ id: 'e-live', issueId: 'i-live', ts: NOW, message: 'm', source: 'server' })
      .run();
    const res = await t.retention();
    expect(res.issues).toBe(1);
    expect(db.select({ id: issues.id }).from(issues).all()).toEqual([{ id: 'i-live' }]);
  });

  it('deletes 1,300 old rows (more than two slices) in one pass', async () => {
    const { sessionId, visitorId } = t.person(t.project.id, 'a');
    const db = t.db();
    const rows = Array.from({ length: 1300 }, (_, i) => ({
      id: `bulk-e-${i}`,
      projectId: t.project.id,
      sessionId,
      visitorId,
      type: 'pageview',
      ts: NOW - 200 * DAY,
      url: 'https://shop.test/',
      props: {},
    }));
    for (let i = 0; i < rows.length; i += 200)
      db.insert(events)
        .values(rows.slice(i, i + 200))
        .run();
    const res = await t.retention();
    expect(res.events).toBe(1300);
    expect(db.select({ n: count() }).from(events).get()?.n).toBe(0);
  });

  it('keeps a row exactly on the cutoff and removes one a millisecond older', async () => {
    const { sessionId, visitorId } = t.person(t.project.id, 'a');
    const cutoff = NOW - 90 * DAY;
    const row = (id: string, ts: number) => ({
      id,
      projectId: t.project.id,
      sessionId,
      visitorId,
      type: 'pageview',
      ts,
      url: 'https://shop.test/',
      props: {},
    });
    t.db()
      .insert(events)
      .values([row('on', cutoff), row('before', cutoff - 1)])
      .run();
    await t.retention();
    expect(t.db().select({ id: events.id }).from(events).all()).toEqual([{ id: 'on' }]);
  });

  it('does not delete a recent session or its visitor', async () => {
    const { sessionId, visitorId } = t.person(t.project.id, 'a', { startedAt: NOW - 10 * DAY });
    await t.retention();
    expect(t.db().select({ id: sessions.id }).from(sessions).all()).toEqual([{ id: sessionId }]);
    expect(t.db().select({ id: visitors.id }).from(visitors).all()).toEqual([{ id: visitorId }]);
  });
});

describe('audit endpoint', () => {
  const t = setup();

  it('lists newest first, honours limit, and rejects a bad limit', async () => {
    t.person(t.project.id, 'a', { userId: 'u-a' });
    await t.erase(`projectId=${t.project.id}&userId=u-a`);
    await t.erase(`projectId=${t.project.id}&userId=u-a`);
    await t.retention();
    const page = await json<{ items: { kind: string; ts: number }[]; nextCursor: string | null }>(
      await t.h.get('/api/privacy/audit?limit=2'),
    );
    const rows = page.items;
    expect(page.nextCursor).toBeNull();
    expect(rows).toHaveLength(2);
    expect(rows[0]!.ts).toBeGreaterThanOrEqual(rows[1]!.ts);
    expect((await t.h.get('/api/privacy/audit?limit=0')).status).toBe(400);
  });
});

describe('password change', () => {
  it('also removes unused OAuth authorization codes, so none can be exchanged after the change', async () => {
    const dir = (await import('node:os')).tmpdir() + `/privacy-codes-${Date.now()}`;
    const { rmSync } = await import('node:fs');
    try {
      const first = makeHarness({ dataDir: dir, password: 'first-password-123' });
      const db = first.db().db;
      const adminId = db.select().from(adminUsers).get()!.id;
      db.insert(oauthClients)
        .values({ id: 'c1', name: 'cli', redirectUris: ['http://localhost/cb'], createdAt: NOW })
        .run();
      db.insert(oauthCodes)
        .values({
          codeHash: 'h',
          clientId: 'c1',
          adminId,
          redirectUri: 'http://localhost/cb',
          codeChallenge: 'x',
          projectIds: [],
          scope: 'mcp:read',
          expiresAt: Date.now() + 600_000,
        })
        .run();
      await first.close();
      const second = makeHarness({ dataDir: dir, password: 'second-password-456' });
      expect(second.db().db.select({ n: count() }).from(oauthCodes).get()?.n).toBe(0);
      await second.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    expect(eq).toBeTruthy();
  });
});
