import { afterEach, describe, expect, it } from 'vite-plus/test';
import { makeHarness, type Harness } from '../testing/harness.ts';
import { seedDatabase, SEED_PROJECT_NAME } from './seed.ts';

let h: Harness;
afterEach(() => h.close());

const n = (h: Harness, sql: string) => (h.db().sqlite.prepare(sql).get() as { n: number }).n;

describe('seed', () => {
  // Seeds 1000 sessions: seconds of CPU, slower when the whole suite runs in parallel.
  it(
    'creates about 1000 sessions with events, and the counts agree with the events',
    { timeout: 30_000 },
    () => {
      h = makeHarness();
      const r = seedDatabase(h.db());
      expect(r.sessions).toBe(1000);
      expect(n(h, 'select count(*) n from sessions')).toBe(1000);
      expect(n(h, 'select count(*) n from visitors')).toBe(250);
      expect(n(h, 'select count(*) n from events')).toBe(r.events);
      expect(r.events).toBeGreaterThan(3000);

      // Session counters must equal the events they summarise.
      const bad = n(
        h,
        `select count(*) n from sessions s where
         s.pageviews != (select count(*) from events e where e.session_id = s.id and e.type = 'pageview') or
         s.clicks != (select count(*) from events e where e.session_id = s.id and e.type = 'click') or
         s.errors != (select count(*) from events e where e.session_id = s.id and e.type = 'error')`,
      );
      expect(bad).toBe(0);
    },
  );

  it('running it again replaces the seed project instead of piling up', () => {
    h = makeHarness();
    seedDatabase(h.db(), { sessions: 50 });
    seedDatabase(h.db(), { sessions: 50 });
    expect(n(h, `select count(*) n from projects where name = '${SEED_PROJECT_NAME}'`)).toBe(1);
    expect(n(h, 'select count(*) n from sessions')).toBe(50);
  });

  it('is deterministic for the same seed and leaves other projects alone', async () => {
    h = makeHarness();
    await h.login();
    const mine = await h.post('/api/projects', { name: 'Mine' });
    expect(mine.status).toBe(201);
    const a = seedDatabase(h.db(), { sessions: 30, seed: 7, now: 1_800_000_000_000 });
    const b = seedDatabase(h.db(), { sessions: 30, seed: 7, now: 1_800_000_000_000 });
    expect(b.events).toBe(a.events);
    expect(n(h, 'select count(*) n from projects')).toBe(2);
  });

  it('respects foreign keys: deleting the project removes all of it', () => {
    h = makeHarness();
    const r = seedDatabase(h.db(), { sessions: 40 });
    h.db().sqlite.prepare('delete from projects where id = ?').run(r.projectId);
    expect([
      n(h, 'select count(*) n from sessions'),
      n(h, 'select count(*) n from events'),
      n(h, 'select count(*) n from visitors'),
    ]).toEqual([0, 0, 0]);
  });
});
