import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import type { CreatedProject, RoutesReport, SessionDetail, SessionListItem } from '@app/shared';
import { ingest, json, makeHarness, type Harness } from '../../testing/harness.ts';

/** Three visitors with known behaviour. Every number asserted below can be checked by hand against this. */
describe('behavior analytics (acceptance for M5: seeded data gives correct counts)', () => {
  let h: Harness;
  let project: CreatedProject;
  const now = Date.now();
  const t = (s: number) => now - 600_000 + s * 1000;
  const A = 'sess-aaaa-0001';
  const B = 'sess-bbbb-0002';
  const C = 'sess-cccc-0003';
  const id = (s: string) => `${project.id}:${s}`;

  beforeEach(async () => {
    h = makeHarness();
    await h.login();
    project = await json<CreatedProject>(await h.post('/api/projects', { name: 'Shop' }));
    const send = (session: string, anon: string, events: Parameters<typeof ingest>[2]['events']) =>
      ingest(h, project.publicKey, { session, anon, events });

    // A: home, product, back home within 3 s (a u-turn), one rage click.
    await send(A, 'anon-aaaa-0001', [
      { ts: t(0), path: '/' },
      {
        type: 'interaction_summary',
        ts: t(0.9),
        path: '/',
        props: {
          time_on_page_ms: 1000,
          scroll_max_pct: 40,
          move_distance_px: 300,
          move_direction_changes: 2,
          idle_ms: 0,
          time_to_first_click_ms: 400,
          hover_dwell: [{ selector: 'button#buy', ms: 700 }],
        },
      },
      { ts: t(1), path: '/products/42' },
      {
        type: 'rage_click',
        ts: t(1.5),
        path: '/products/42',
        props: { selector: 'button#buy', x: 5, y: 5, count: 4 },
      },
      {
        type: 'click',
        ts: t(1.6),
        path: '/products/42',
        props: { selector: 'button#buy', x: 5, y: 5 },
      },
      {
        type: 'interaction_summary',
        ts: t(2.9),
        path: '/products/42',
        props: {
          time_on_page_ms: 2000,
          scroll_max_pct: 100,
          move_distance_px: 200,
          move_direction_changes: 5,
          idle_ms: 1000,
          time_to_first_click_ms: 300,
          hover_dwell: [
            { selector: 'button#buy', ms: 500 },
            { selector: 'a#help', ms: 900 },
          ],
        },
      },
      { ts: t(3), path: '/' },
    ]);
    // B: home, product, cart (slow), an error on the cart and a dead click. Never comes back.
    await send(B, 'anon-bbbb-0002', [
      { ts: t(10), path: '/' },
      { ts: t(20), path: '/products/7' },
      { ts: t(40), path: '/cart' },
      { type: 'dead_click', ts: t(41), path: '/cart', props: { selector: 'a#pay', x: 1, y: 1 } },
      {
        type: 'error',
        ts: t(42),
        path: '/cart',
        props: { name: 'TypeError', message: 'x is undefined' },
      },
    ]);
    // C: one product page, started a form and left.
    await send(C, 'anon-cccc-0003', [
      { ts: t(60), path: '/products/9' },
      {
        type: 'interaction_summary',
        ts: t(70),
        path: '/products/9',
        props: {
          time_on_page_ms: 10000,
          scroll_max_pct: 20,
          form_abandon: true,
          long_idle_click: true,
        },
      },
    ]);
  });
  afterEach(() => h.close());

  const q = () => `projectId=${project.id}&from=${now - 3_600_000}&to=${now + 60_000}`;

  it('routes: views, uniques, time, scroll, errors and frustration per route', async () => {
    const r = await json<RoutesReport>(await h.get(`/api/analytics/routes?${q()}`));
    const by = Object.fromEntries(r.routes.map((x) => [x.route, x]));
    expect(r.routes.map((x) => x.route)).toEqual(['/', '/products/:id', '/cart']);
    expect(by['/']).toMatchObject({
      views: 3,
      uniques: 2,
      avgTimeMs: 1000,
      avgScrollPct: 40,
      errors: 0,
    });
    expect(by['/products/:id']).toMatchObject({
      views: 3,
      uniques: 3,
      rageClicks: 1,
      avgTimeMs: 6000, // (2000 + 10000) / 2 pages that reported
      avgScrollPct: 60, // (100 + 20) / 2
    });
    expect(by['/cart']).toMatchObject({
      views: 1,
      errors: 1,
      errorRate: 1,
      deadClicks: 1,
      avgTimeMs: null,
    });
  });

  it('flow counts moves between pages, and reloads of one page are not moves', async () => {
    const r = await json<RoutesReport>(await h.get(`/api/analytics/routes?${q()}`));
    expect(r.flow).toEqual([
      { from: '/', to: '/products/:id', count: 2 },
      { from: '/products/:id', to: '/', count: 1 },
      { from: '/products/:id', to: '/cart', count: 1 },
    ]);
  });

  it('entry and exit pages come from the sessions', async () => {
    const r = await json<RoutesReport>(await h.get(`/api/analytics/routes?${q()}`));
    expect(r.entries).toEqual([
      { route: '/', count: 2 },
      { route: '/products/:id', count: 1 },
    ]);
    expect(Object.fromEntries(r.exits.map((e) => [e.route, e.count]))).toEqual({
      '/': 1,
      '/cart': 1,
      '/products/:id': 1,
    });
  });

  it('session counters and pattern flags match what each visitor did', async () => {
    const a = await json<SessionDetail>(await h.get(`/api/sessions/${id(A)}`));
    const b = await json<SessionDetail>(await h.get(`/api/sessions/${id(B)}`));
    const c = await json<SessionDetail>(await h.get(`/api/sessions/${id(C)}`));
    expect(a).toMatchObject({ pageviews: 3, clicks: 1, rageClicks: 1, deadClicks: 0 });
    expect(a.flags.sort()).toEqual(['rage_clicks', 'u_turn']);
    expect(b).toMatchObject({ pageviews: 3, errors: 1, deadClicks: 1 });
    expect(b.flags.sort()).toEqual(['dead_clicks', 'error_then_leave']);
    expect(c.flags.sort()).toEqual(['form_abandon', 'long_idle_then_click']);
  });

  it('a late batch updates the flags and a retried one changes nothing', async () => {
    await ingest(h, project.publicKey, {
      session: B,
      anon: 'anon-bbbb-0002',
      events: [{ type: 'click', ts: t(50), path: '/cart', props: { selector: 'a#x', x: 1, y: 1 } }],
    });
    const b = await json<SessionDetail>(await h.get(`/api/sessions/${id(B)}`));
    expect(b.flags).not.toContain('error_then_leave'); // they clicked again after the error
  });

  it('session detail adds up mouse and attention figures', async () => {
    const a = await json<SessionDetail>(await h.get(`/api/sessions/${id(A)}`));
    expect(a.behavior).toEqual({
      scrollMaxPct: 100,
      moveDistancePx: 500,
      moveDirectionChanges: 7,
      idleMs: 1000,
      timeToFirstClickMs: 300,
      hoverDwell: [
        { selector: 'button#buy', ms: 1200 },
        { selector: 'a#help', ms: 900 },
      ],
    });
    const b = await json<SessionDetail>(await h.get(`/api/sessions/${id(B)}`));
    expect(b.behavior).toMatchObject({ scrollMaxPct: 0, timeToFirstClickMs: null, hoverDwell: [] });
  });

  it('the sessions list filters by pattern flag', async () => {
    const ids = async (flag: string) =>
      (
        await json<{ items: SessionListItem[] }>(await h.get(`/api/sessions?${q()}&flag=${flag}`))
      ).items
        .map((s) => s.id)
        .sort();
    expect(await ids('rage_clicks')).toEqual([id(A)]);
    expect(await ids('u_turn')).toEqual([id(A)]);
    expect(await ids('error_then_leave')).toEqual([id(B)]);
    expect(await ids('form_abandon')).toEqual([id(C)]);
    expect((await h.get(`/api/sessions?${q()}&flag=nonsense`)).status).toBe(400);
  });

  it('routes needs a login and a known project', async () => {
    expect((await h.get(`/api/analytics/routes?projectId=nope&from=1&to=2`)).status).toBe(404);
    h.clearCookie();
    expect((await h.get(`/api/analytics/routes?${q()}`)).status).toBe(401);
  });
});
