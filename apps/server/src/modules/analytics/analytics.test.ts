import type { CreatedProject, Overview } from '@app/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import { ingest, json, loggedIn, makeHarness, type Harness } from '../../testing/harness.ts';
import { AnalyticsModule } from './analytics.module.ts';
import { AnalyticsRepo } from './analytics.repo.ts';
import { QUARTER_HOUR_MS } from './buckets.ts';

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** Labels of the points that have pageviews. */
const busyLabels = (o: Overview) =>
  o.series.filter((p) => p.pageviews > 0).map(({ key: label }) => label);

describe('GET /api/analytics/overview', () => {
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

  const overview = async (q: Record<string, string | number> = {}) => {
    const params = new URLSearchParams({
      projectId: project.id,
      from: String(now - 7 * DAY),
      to: String(now + HOUR),
      tz: 'UTC',
      ...Object.fromEntries(Object.entries(q).map(([k, v]) => [k, String(v)])),
    });
    return h.get(`/api/analytics/overview?${params}`);
  };

  it('groups pageviews and sessions into whole 15 minute slots, not one group per row', async () => {
    const slotStart = Math.floor((now - HOUR) / QUARTER_HOUR_MS) * QUARTER_HOUR_MS;
    for (let i = 0; i < 3; i++) {
      await ingest(h, project.publicKey, {
        anon: `slot-anon-${i}`,
        session: `slot-session-${i}`,
        events: [0, 1, 2].map((k) => ({
          ts: slotStart + 1000 + i * 60_000 + k * 7_000,
          path: `/p${k}`,
        })),
      });
    }
    const repo = h.container.injectFor(AnalyticsModule)(AnalyticsRepo);
    const pv = repo.pageviewSlots(project.id, now - 7 * DAY, now + HOUR);
    expect(pv).toEqual([{ slot: slotStart / QUARTER_HOUR_MS, n: 9 }]);
    const ss = repo.sessionSlots(project.id, now - 7 * DAY, now + HOUR);
    expect(ss).toEqual([{ slot: slotStart / QUARTER_HOUR_MS, n: 3 }]);
  });

  it('is all zeros with a full, zero-filled series for an empty project', async () => {
    const body = await json<Overview>(await overview());
    expect(body.totals).toEqual({
      users: 0,
      sessions: 0,
      pageviews: 0,
      requests: 0,
      errors: 0,
      avgSessionMs: 0,
    });
    expect(body.bucket).toBe('day');
    expect(body.series.length).toBeGreaterThanOrEqual(7);
    expect(body.series.every((p) => p.sessions === 0 && p.pageviews === 0)).toBe(true);
  });

  it('counts sessions, pageviews, errors and merges one user across two devices', async () => {
    const t = now - 2 * HOUR;
    // u-1 on a laptop and a phone, plus one anonymous visitor: 2 people, 3 sessions.
    await ingest(h, project.publicKey, {
      anon: 'anon-laptop-1',
      session: 'sess-laptop-1',
      user: 'u-1',
      events: [
        { ts: t, path: '/' },
        { ts: t + 4000, path: '/products/7' },
        { type: 'error', ts: t + 4500, path: '/products/7' },
        { type: 'custom', ts: t + 5000, path: '/products/7', props: { name: 'add_to_cart' } },
      ],
    });
    await ingest(h, project.publicKey, {
      anon: 'anon-phone-0001',
      session: 'sess-phone-0001',
      user: 'u-1',
      events: [{ ts: t + 1000, path: '/' }],
    });
    await ingest(h, project.publicKey, {
      anon: 'anon-visitor-2',
      session: 'sess-visitor-02',
      events: [{ ts: t + 2000, path: '/pricing' }],
    });

    const { totals } = await json<Overview>(await overview());
    expect(totals.users).toBe(2);
    expect(totals.sessions).toBe(3);
    expect(totals.pageviews).toBe(4); // the custom and error events are not pageviews
    expect(totals.errors).toBe(1);
    expect(totals.avgSessionMs).toBe(Math.round(5000 / 3));
  });

  it('leaves out events and sessions outside the range', async () => {
    await ingest(h, project.publicKey, { events: [{ ts: now - 20 * DAY, path: '/old' }] });
    const body = await json<Overview>(await overview());
    expect(body.totals.sessions).toBe(0);
    expect(body.totals.pageviews).toBe(0);
  });

  it('uses hourly points for a short range and puts a session in the right hour', async () => {
    const t = now - 30 * 60_000;
    await ingest(h, project.publicKey, { events: [{ ts: t }] });
    const body = await json<Overview>(await overview({ from: now - 6 * HOUR, to: now + HOUR }));
    expect(body.bucket).toBe('hour');
    expect(busyLabels(body)).toEqual([new Date(t).toISOString().slice(0, 13)]);
  });

  it('buckets by the viewer time zone: 23:30 UTC is already the next day in Tokyo', async () => {
    const day = new Date(now - 3 * DAY);
    const t = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 23, 30);
    await ingest(h, project.publicKey, { events: [{ ts: t }] });

    const utc = await json<Overview>(await overview({ tz: 'UTC' }));
    const tokyo = await json<Overview>(await overview({ tz: 'Asia/Tokyo' }));
    expect(busyLabels(utc)).toEqual([new Date(t).toISOString().slice(0, 10)]);
    expect(busyLabels(tokyo)).toEqual([new Date(t + DAY).toISOString().slice(0, 10)]);
  });

  it('keeps projects apart', async () => {
    const other = await json<CreatedProject>(await h.post('/api/projects', { name: 'Other' }));
    await ingest(h, other.publicKey, { events: [{ ts: now - HOUR }] });
    expect((await json<Overview>(await overview())).totals.pageviews).toBe(0);
  });

  it('validates the query and the project', async () => {
    expect((await overview({ tz: 'Mars/Base' })).status).toBe(400);
    expect((await overview({ from: now, to: now - 1 })).status).toBe(400);
    expect((await overview({ from: 0, to: now })).status).toBe(400); // wider than 366 days
    expect((await overview({ projectId: 'missing' })).status).toBe(404);
    expect((await h.get('/api/analytics/overview')).status).toBe(400);
  });

  it('needs a session', async () => {
    const anon = makeHarness();
    expect((await anon.get('/api/analytics/overview')).status).toBe(401);
    await anon.close();
  });
});
