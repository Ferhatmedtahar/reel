import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import type { CreatedProject, Heatmap } from '@app/shared';
import { ingest, json, makeHarness, type Harness } from '../../testing/harness.ts';
import { parseCells } from '../ingest/cells.ts';

const DESKTOP = { w: 1440, h: 900 };
const MOBILE = { w: 390, h: 844 };

describe('heatmaps', () => {
  let h: Harness;
  let project: CreatedProject;
  const now = Date.now();
  let n = 0;

  beforeEach(async () => {
    h = makeHarness();
    await h.login();
    project = await json<CreatedProject>(await h.post('/api/projects', { name: 'Shop' }));
  });
  afterEach(() => h.close());

  /** One page view of `path` that left a summary with these cells and this scroll depth. */
  const page = (
    path: string,
    props: Record<string, unknown>,
    viewport = DESKTOP,
    ts = now - 60_000,
  ) => {
    n += 1;
    return ingest(h, project.publicKey, {
      session: `heat-session-${n}`,
      anon: `heat-anon-${n}`,
      viewport,
      events: [
        { ts, path },
        { type: 'interaction_summary', ts: ts + 5000, path, props },
      ],
    });
  };
  const get = async (params: Record<string, string>) => {
    const q = new URLSearchParams({
      projectId: project.id,
      from: String(now - 3_600_000),
      to: String(now + 60_000),
      ...params,
    });
    return json<Heatmap>(await h.get(`/api/heatmaps?${q}`));
  };

  it('sums click cells across page views of a route (ids normalized)', async () => {
    await page('/products/1', {
      click_cells: [
        [10, 4, 2],
        [11, 4, 1],
      ],
    });
    await page('/products/2', { click_cells: [[10, 4, 3]] });
    const m = await get({ route: '/products/:id', kind: 'click' });
    expect(m.cells.sort((a, b) => a.x - b.x)).toEqual([
      { x: 10, y: 4, count: 5 },
      { x: 11, y: 4, count: 1 },
    ]);
    expect(m.maxCount).toBe(5);
    expect(m.pages).toBe(2);
  });

  it('keeps clicks and moves apart, and viewport classes apart', async () => {
    await page('/', { click_cells: [[1, 1, 1]], move_cells: [[2, 2, 7]] });
    await page('/', { click_cells: [[3, 3, 4]] }, MOBILE);
    expect((await get({ route: '/', kind: 'move' })).cells).toEqual([{ x: 2, y: 2, count: 7 }]);
    expect((await get({ route: '/', kind: 'click' })).cells).toEqual([{ x: 1, y: 1, count: 1 }]);
    expect((await get({ route: '/', kind: 'click', viewport: 'mobile' })).cells).toEqual([
      { x: 3, y: 3, count: 4 },
    ]);
    expect((await get({ route: '/', kind: 'click', viewport: 'tablet' })).cells).toEqual([]);
  });

  it('a retried batch adds nothing', async () => {
    const body = {
      batch_id: 'heat-batch-retry',
      sent_at: Date.now(),
      sdk: { name: 't', version: '0' },
      session_id: 'heat-retry-session',
      anon_id: 'heat-retry-anon',
      user_id: null,
      viewport: DESKTOP,
      events: [
        {
          id: 'heat-evt-0001',
          type: 'pageview',
          ts: now - 9000,
          url: 'https://shop.test/',
          props: {},
        },
        {
          id: 'heat-evt-0002',
          type: 'interaction_summary',
          ts: now - 8000,
          url: 'https://shop.test/',
          props: { click_cells: [[5, 5, 2]] },
        },
      ],
    };
    const send = () =>
      h.app.request('/v1/e', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-project-key': project.publicKey,
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36',
        },
        body: JSON.stringify(body),
      });
    await send();
    await send();
    expect((await get({ route: '/', kind: 'click' })).cells).toEqual([{ x: 5, y: 5, count: 2 }]);
  });

  it('scroll depth: share of page views that reached each 10 percent', async () => {
    await page('/blog', { scroll_max_pct: 100 });
    await page('/blog', { scroll_max_pct: 55 });
    await page('/blog', { scroll_max_pct: 20 });
    await page('/blog', {});
    const m = await get({ route: '/blog', kind: 'scroll' });
    expect(m.pages).toBe(4);
    expect(m.cells).toEqual([]);
    const at = (p: number) => m.scroll.find((b) => b.pct === p)!.reached;
    expect(at(10)).toBe(0.75);
    expect(at(20)).toBe(0.75);
    expect(at(50)).toBe(0.5);
    expect(at(60)).toBe(0.25);
    expect(at(100)).toBe(0.25);
  });

  it('points at the newest recorded page view of the route for the backdrop', async () => {
    await page('/', { click_cells: [[1, 1, 1]] });
    expect((await get({ route: '/', kind: 'click' })).snapshot).toBeNull(); // nothing recorded yet
    const sessionId = `${project.id}:heat-session-${n}`;
    h.db()
      .sqlite.prepare('update sessions set replay_first_ts = ? where id = ?')
      .run(now - 70_000, sessionId);
    const m = await get({ route: '/', kind: 'click' });
    expect(m.snapshot).toMatchObject({ sessionId, viewportW: DESKTOP.w });
    expect(Math.abs(m.snapshot!.ts - (now - 60_000))).toBeLessThan(500);
    // Another viewport class has its own backdrop.
    expect((await get({ route: '/', kind: 'click', viewport: 'mobile' })).snapshot).toBeNull();
  });

  it('rejects bad queries and needs a login', async () => {
    expect((await h.get(`/api/heatmaps?projectId=${project.id}&from=1&to=2`)).status).toBe(400);
    expect(
      (await h.get(`/api/heatmaps?projectId=${project.id}&route=/&viewport=watch&from=1&to=2`))
        .status,
    ).toBe(400);
    expect((await h.get(`/api/heatmaps?projectId=nope&route=/&from=1&to=2`)).status).toBe(404);
    h.clearCookie();
    expect((await h.get(`/api/heatmaps?projectId=${project.id}&route=/&from=1&to=2`)).status).toBe(
      401,
    );
  });
});

describe('parseCells', () => {
  it('keeps valid cells and drops everything malformed or out of the grid', () => {
    expect(
      parseCells([
        [0, 0, 1],
        [49, 1999, 3],
        [50, 0, 1], // column out of range
        [0, 2000, 1], // row out of range
        [1, 1, 0], // zero count
        [-1, 1, 1],
        [1.5, 1, 1],
        ['1', 1, 1],
        [1, 1],
        null,
        [2, 2, 99_999_999], // capped
      ]),
    ).toEqual([
      [0, 0, 1],
      [49, 1999, 3],
      [2, 2, 10_000],
    ]);
    expect(parseCells('nope')).toEqual([]);
    expect(parseCells(Array.from({ length: 1000 }, () => [1, 1, 1]))).toHaveLength(150);
  });
});
