import type { CreatedProject, Page, SessionSummary, UserDetail, UserSummary } from '@app/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import { ingest, json, loggedIn, makeHarness, type Harness } from '../../testing/harness.ts';

const DAY = 86_400_000;

const who = (u: UserSummary) => u.userId ?? u.anonId;

describe('users API', () => {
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

  const list = async (q: Record<string, string | number> = {}) => {
    const params = new URLSearchParams({
      projectId: project.id,
      from: String(now - 7 * DAY),
      to: String(now + DAY),
      ...Object.fromEntries(Object.entries(q).map(([k, v]) => [k, String(v)])),
    });
    return h.get(`/api/users?${params}`);
  };

  /** Three people: u-1 (laptop + phone), an anonymous visitor, and u-2. Newest activity first: u-2. */
  async function seed() {
    const t = now - 3_600_000;
    await ingest(h, project.publicKey, {
      anon: 'anon-laptop-1',
      session: 'sess-laptop-1',
      user: 'u-1',
      events: [
        { ts: t, path: '/' },
        { ts: t + 1000, path: '/products/7' },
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

  async function userOne(): Promise<UserSummary> {
    const { items } = await json<Page<UserSummary>>(await list());
    return items.find((u) => u.userId === 'u-1')!;
  }

  it('is an empty page for a project with no traffic', async () => {
    const page = await json<Page<UserSummary>>(await list());
    expect(page).toEqual({ items: [], nextCursor: null });
  });

  it('lists one row per person: a user on two devices is merged, newest activity first', async () => {
    await seed();
    const { items } = await json<Page<UserSummary>>(await list());
    expect(items.map(who)).toEqual(['u-2', 'anon-visitor-2', 'u-1']);
    const u1 = await userOne();
    expect(u1).toMatchObject({ sessions: 2, pageviews: 3, errors: 1 });
    expect(u1.firstSeen).toBeLessThan(u1.lastSeen);
  });

  it('pages with an opaque cursor and never repeats or skips a person', async () => {
    await seed();
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page: Page<UserSummary> = await json(
        await list({ limit: 1, ...(cursor ? { cursor } : {}) }),
      );
      seen.push(...page.items.map(who));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor && pages < 10);
    expect(seen).toEqual(['u-2', 'anon-visitor-2', 'u-1']);
    expect(pages).toBe(3);
  });

  it('only lists people active in the range', async () => {
    await seed();
    await ingest(h, project.publicKey, {
      anon: 'anon-old-00001',
      session: 'sess-old-00001',
      events: [{ ts: now - 20 * DAY }],
    });
    const { items } = await json<Page<UserSummary>>(await list());
    expect(items).toHaveLength(3);
  });

  it('rejects a bad cursor, a page size over 200 and an unknown project', async () => {
    expect((await list({ cursor: 'garbage' })).status).toBe(400);
    expect((await list({ limit: 201 })).status).toBe(400);
    expect((await list({ projectId: 'missing' })).status).toBe(404);
  });

  it('shows a person: merged totals and their top routes', async () => {
    await seed();
    const u1 = await userOne();
    const detail = await json<UserDetail>(await h.get(`/api/users/${u1.id}`));
    expect(detail).toMatchObject({ userId: 'u-1', sessions: 2, pageviews: 3, errors: 1 });
    expect(detail.topRoutes[0]).toEqual({ route: '/products/:id', views: 2 });
    expect((await h.get('/api/users/nope')).status).toBe(404);
  });

  it('lists a person sessions newest first, across devices, with a cursor', async () => {
    await seed();
    const u1 = await userOne();
    const first = await json<Page<SessionSummary>>(
      await h.get(`/api/users/${u1.id}/sessions?limit=1`),
    );
    expect(first.items).toHaveLength(1);
    expect(first.nextCursor).not.toBeNull();
    expect(first.items[0]).toMatchObject({ browser: 'Chrome', os: 'Windows', device: 'desktop' });
    const second = await json<Page<SessionSummary>>(
      await h.get(`/api/users/${u1.id}/sessions?limit=1&cursor=${first.nextCursor}`),
    );
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    expect(second.items[0]!.startedAt).toBeLessThan(first.items[0]!.startedAt);
    expect((await h.get('/api/users/nope/sessions')).status).toBe(404);
  });

  it('needs a session', async () => {
    const anon = makeHarness();
    expect((await anon.get('/api/users')).status).toBe(401);
    await anon.close();
  });
});
