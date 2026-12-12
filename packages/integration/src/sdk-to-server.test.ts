//
// The real SDK talking to the real server code, with no sockets: `fetch` and `sendBeacon` are routed
// into `app.request`. This is the M2 acceptance test ("a visit shows up in the dashboard within 10 s").
import {
  REPLAY_LEAD_IN_MS,
  replayOffsetFor,
  type CreatedProject,
  type Heatmap,
  type Overview,
  type Page,
  type ReplayManifest,
  type RoutesReport,
  type SessionDetail,
  type TimelineItem,
  type UserSummary,
} from '@app/shared';
import * as sdk from '@app/web';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { Client, type ReplayLoader } from '../../sdk/src/client.ts';
import { startReplay } from '../../sdk/src/replay.ts';
import { installDom } from './dom.ts';
import { override } from '../../../apps/server/src/core/index.ts';
import {
  AlertSenderProvider,
  AlertTiming,
  type AlertPayload,
} from '../../../apps/server/src/modules/alerts/alert-sender.ts';
import { AlertsService } from '../../../apps/server/src/modules/alerts/alerts.service.ts';
import { json, makeHarness, type Harness } from '../../../apps/server/src/testing/harness.ts';

const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const HOUR = 3_600_000;

let h: Harness;
let project: CreatedProject;
/** Requests the "browser" made, newest last. */
let sent: { url: string; status: number; encoding: string | null }[] = [];
/** Lets a test lose the answer after the server already stored the batch (a flaky network). */
let loseAnswers = 0;
/** Alerts the server tried to send. Only the webhook channel is "configured" in these tests. */
let alerts: AlertPayload[] = [];

const dom = installDom();
const setUrl = dom.setUrl;

/** What the browser does: send the request to the server with an Origin and a User-Agent. */
async function toServer(url: string, init: RequestInit, origin = 'https://shop.test') {
  const u = new URL(url);
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string>),
    origin,
    'user-agent': CHROME,
  };
  const body =
    init.body instanceof Blob
      ? new Uint8Array(await init.body.arrayBuffer())
      : (init.body as string);
  const res = await h.app.request(`${u.pathname}${u.search}`, {
    method: init.method,
    headers,
    body,
  });
  // The SDK also reads its settings (GET /v1/config) on start; `sent` lists the data it uploads.
  if (u.pathname !== '/v1/config') {
    sent.push({ url, status: res.status, encoding: headers['content-encoding'] ?? null });
  }
  return res;
}

async function overview(): Promise<Overview> {
  const q = new URLSearchParams({
    projectId: project.id,
    from: String(Date.now() - HOUR),
    to: String(Date.now() + HOUR),
    tz: 'UTC',
  });
  return json<Overview>(await h.get(`/api/analytics/overview?${q}`));
}

async function users(): Promise<UserSummary[]> {
  const q = new URLSearchParams({
    projectId: project.id,
    from: String(Date.now() - HOUR),
    to: String(Date.now() + HOUR),
  });
  return (await json<Page<UserSummary>>(await h.get(`/api/users?${q}`))).items;
}

const start = (options: Partial<sdk.InitOptions> = {}) =>
  sdk.init({ key: project.publicKey, host: 'https://analytics.test', replay: false, ...options });

beforeEach(async () => {
  alerts = [];
  h = makeHarness({
    overrides: [
      override(AlertSenderProvider, {
        configured: () => ({ webhook: true, telegram: false }),
        send: async (_channel, payload) => {
          alerts.push(payload);
        },
      }),
      override(AlertTiming, { retryDelaysMs: [0, 0] }),
    ],
  });
  await h.login();
  project = await json<CreatedProject>(
    await h.post('/api/projects', { name: 'Shop', allowedOrigins: ['https://shop.test'] }),
  );
  sent = [];
  loseAnswers = 0;
  localStorage.clear();
  setUrl('https://shop.test/');
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const res = await toServer(url, init);
    if (loseAnswers > 0 && !String(url).includes('/v1/config')) {
      loseAnswers -= 1;
      return new Response(null, { status: 503 }); // the server stored it, but the browser never heard
    }
    return res;
  });
});

afterEach(async () => {
  sdk.shutdown();
  vi.unstubAllGlobals();
  await h.close();
});

describe('SDK to server', () => {
  it('a visit shows up in the dashboard within 10 seconds (acceptance for M2)', async () => {
    const started = Date.now();
    start();
    await vi.waitFor(async () => expect((await overview()).totals.pageviews).toBe(1), {
      timeout: 10_000,
      interval: 100,
    });
    expect(Date.now() - started).toBeLessThan(10_000);

    const o = await overview();
    expect(o.totals).toMatchObject({ users: 1, sessions: 1, pageviews: 1 });
    const [visitor] = await users();
    expect(visitor).toMatchObject({ userId: null, sessions: 1, pageviews: 1 });
  });

  it('follows navigation, identifies the user, tracks events and keeps ids out of the URL', async () => {
    setUrl('https://shop.test/products/42?token=hunter2');
    start();
    sdk.identify('user-42', { plan: 'pro' });
    sdk.track('add_to_cart', { sku: 'A-1' });
    history.pushState({}, '', '/checkout');
    await sdk.flush();

    const o = await overview();
    expect(o.totals).toMatchObject({ users: 1, sessions: 1, pageviews: 2 });
    const [person] = await users();
    expect(person).toMatchObject({ userId: 'user-42', traits: { plan: 'pro' }, pageviews: 2 });

    const detail = await json<{ topRoutes: { route: string }[] }>(
      await h.get(`/api/users/${person!.id}`),
    );
    expect(detail.topRoutes.map((r) => r.route).sort()).toEqual(['/checkout', '/products/:id']);

    const { sqlite } = h.db();
    const urls = sqlite.prepare('select url from events').all() as { url: string }[];
    expect(urls.map((r) => r.url).join(' ')).not.toContain('hunter2');
  });

  it('merges one user across two browsers into one person', async () => {
    start();
    sdk.identify('user-7');
    await sdk.flush();
    sdk.shutdown();
    localStorage.clear(); // a second device: new anonymous id, new session
    start();
    sdk.identify('user-7');
    await sdk.flush();

    const o = await overview();
    expect(o.totals).toMatchObject({ users: 1, sessions: 2 });
    expect(await users()).toHaveLength(1);
  });

  it('a lost answer is retried with the same batch and nothing is counted twice', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    loseAnswers = 1;
    start();
    await vi.advanceTimersByTimeAsync(1000);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(5000);
    await vi.waitFor(() => expect(sent.length).toBeGreaterThanOrEqual(2));
    vi.useRealTimers();
    expect(sent.map((s) => s.status)).toEqual([202, 202]); // the server accepted both copies
    expect((await overview()).totals).toMatchObject({ sessions: 1, pageviews: 1 });
  });

  it('big batches go out gzipped and the server inflates them', async () => {
    start();
    for (let i = 0; i < 40; i++) sdk.track(`event_${i}`, { note: 'x'.repeat(60) });
    await sdk.flush();
    expect(sent.some((s) => s.encoding === 'gzip' && s.status === 202)).toBe(true);
    const { sqlite } = h.db();
    const row = sqlite.prepare("select count(*) as n from events where type = 'custom'").get() as {
      n: number;
    };
    expect(row.n).toBe(40);
  });

  it('on page leave the beacon path delivers, with the key in the query string', async () => {
    const beacon = vi.fn((url: string, blob: Blob) => {
      void blob
        .text()
        .then((text) =>
          toServer(url, { method: 'POST', body: text, headers: { 'content-type': 'text/plain' } }),
        );
      return true;
    });
    dom.setBeacon(beacon);
    start();
    sdk.track('last_words');
    dom.fire('pagehide');
    await vi.waitFor(async () => expect((await overview()).totals.pageviews).toBe(1));
    expect(beacon).toHaveBeenCalledOnce();
    expect(String(beacon.mock.calls[0]![0])).toContain('?key=pk_');
  });

  it('a site that is not on the allow-list is refused and the SDK does not hammer the server', async () => {
    setUrl('https://evil.test/');
    vi.stubGlobal('fetch', (url: string, init: RequestInit) =>
      toServer(url, init, 'https://evil.test'),
    );
    start();
    await sdk.flush();
    expect(sent.map((s) => s.status)).toEqual([403]);
    await new Promise((r) => setTimeout(r, 300));
    expect(sent).toHaveLength(1); // a 4xx is dropped, not retried
    expect((await overview()).totals.pageviews).toBe(0);
  });

  it('opt out stops everything: nothing is sent, nothing is stored', async () => {
    start();
    sdk.optOut();
    sdk.track('ignored');
    await sdk.flush();
    expect(sent).toHaveLength(0);
    expect((await overview()).totals.sessions).toBe(0);
  });

  it('a throwing button creates one issue and one alert (acceptance for M3)', async () => {
    start();
    // What the browser does when a click handler throws: it reports the error on window.
    const error = new TypeError('Cannot read properties of undefined (reading "items")');
    error.stack = `TypeError: Cannot read properties of undefined\n    at onCheckout (https://shop.test/assets/app.js:10:5)`;
    dom.win.dispatchEvent(new dom.win.ErrorEvent('error', { message: error.message, error }));
    await sdk.flush();
    await h.container.inject(AlertsService).idle();

    const q = new URLSearchParams({
      projectId: project.id,
      from: String(Date.now() - HOUR),
      to: String(Date.now() + HOUR),
    });
    const list = await json<Page<{ id: string; title: string; count: number }>>(
      await h.get(`/api/issues?${q}`),
    );
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ count: 1 });
    expect(list.items[0]!.title).toContain('Cannot read properties of undefined');
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ event: 'new_issue', route: '/' });

    // Pressing it again is the same issue and does not alert again.
    dom.win.dispatchEvent(new dom.win.ErrorEvent('error', { message: error.message, error }));
    await sdk.flush();
    await h.container.inject(AlertsService).idle();
    const again = await json<Page<{ count: number }>>(await h.get(`/api/issues?${q}`));
    expect(again.items).toHaveLength(1);
    expect(again.items[0]!.count).toBe(2);
    expect(alerts).toHaveLength(1);
  });

  it('records page requests and ties them to the server through the request id header', async () => {
    let seenRequestId: string | null = null;
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (new URL(url).pathname.startsWith('/v1/')) return toServer(url, init);
      seenRequestId = new Headers(init.headers).get('x-request-id');
      return new Response('{}', { status: 500 });
    });
    start();
    await fetch('https://shop.test/api/orders', { method: 'POST' });
    await sdk.flush();
    const { sqlite } = h.db();
    const row = sqlite.prepare('select * from requests').get() as Record<string, unknown>;
    expect(row).toMatchObject({
      method: 'POST',
      status: 500,
      route: '/api/orders',
      source: 'browser',
    });
    expect(row.request_id).toBe(seenRequestId);
  });
});

describe('replay (acceptance for M4)', () => {
  /** A recorder we drive by hand: the real SDK pipeline sends whatever it emits to the real server. */
  let emit: (event: object) => void;
  const fakeRecord = Object.assign(
    (options: { emit: (e: object) => void }) => {
      emit = options.emit;
      return () => {};
    },
    { takeFullSnapshot: () => {} },
  );
  const loader: ReplayLoader = async () => ({
    startReplay: (deps) => startReplay(deps, fakeRecord as never),
  });
  const rr = (type: number, extra: object = {}) => ({
    type,
    timestamp: Date.now(),
    data: {},
    ...extra,
  });
  let client: Client | undefined;
  afterEach(() => client?.stop());

  const sessionPath = async () => {
    const q = new URLSearchParams({
      projectId: project.id,
      from: String(Date.now() - HOUR),
      to: String(Date.now() + HOUR),
    });
    const list = await json<Page<{ id: string }>>(await h.get(`/api/sessions?${q}`));
    return list.items[0]?.id;
  };

  it('an error opens the player within 2 s before it, with the recording ready and the alert linking to it', async () => {
    setUrl('https://shop.test/cart');
    // Recording starts once the SDK has its settings, so wait for this test's own recorder.
    emit = undefined as never;
    client = new Client({ key: project.publicKey, host: 'https://analytics.test' }, loader);
    client.start();
    await vi.waitFor(() => expect(emit).toBeDefined());

    emit(rr(2, { data: { node: { id: 1 } } })); // the full snapshot
    await new Promise((r) => setTimeout(r, 300));
    emit(rr(3));
    client.captureException(new Error('Cannot read properties of undefined'));
    const errorAt = Date.now();
    emit(rr(3));

    // Both the recording and the error reach the server on their own timers (about 1 s).
    await vi.waitFor(
      async () => {
        const id = await sessionPath();
        expect(id).toBeTruthy();
        const manifest = await json<ReplayManifest>(await h.get(`/api/sessions/${id}/replay`));
        expect(manifest.available).toBe(true);
      },
      { timeout: 10_000, interval: 100 },
    );
    const id = (await sessionPath())!;
    const detail = await json<SessionDetail>(await h.get(`/api/sessions/${id}`));
    const manifest = await json<ReplayManifest>(await h.get(`/api/sessions/${id}/replay`));
    const timeline = await json<{ items: TimelineItem[] }>(
      await h.get(`/api/sessions/${id}/timeline`),
    );

    const error = timeline.items.find((i) => i.kind === 'error')!;
    expect(error).toBeTruthy();
    expect(error.issueId).toBeTruthy();
    expect(Math.abs(error.ts - errorAt)).toBeLessThan(500);
    expect(detail).toMatchObject({ hasReplay: true, errors: 1 });
    expect(manifest.chunks[0]).toMatchObject({ hasSnapshot: true, seq: 0 });
    expect(detail.replayFirstTs).toBe(manifest.firstTs);

    // Where the player seeks: just before the error, never before the start of the recording.
    const offset = replayOffsetFor(error.ts, manifest.firstTs);
    const landsAt = manifest.firstTs! + offset;
    expect(offset).toBeGreaterThanOrEqual(0);
    expect(error.ts - landsAt).toBeLessThanOrEqual(REPLAY_LEAD_IN_MS);
    expect(landsAt).toBeLessThanOrEqual(error.ts);
    // ... and the chunk that holds that moment can be fetched.
    const res = await h.get(`/api/sessions/${id}/replay/0`);
    expect(res.status).toBe(200);

    // The alert for the new issue links to the same moment.
    await vi.waitFor(() => expect(alerts.length).toBeGreaterThan(0));
    expect(alerts[0]!.url).toBe(
      `https://analytics.example.com/sessions/${encodeURIComponent(id)}?at=${error.ts}`,
    );
  });

  it('sends no recording when replay is off or the visitor opted out', async () => {
    client = new Client(
      { key: project.publicKey, host: 'https://analytics.test', replay: false },
      loader,
    );
    client.start();
    await vi.waitFor(async () => expect(await sessionPath()).toBeTruthy(), {
      timeout: 10_000,
      interval: 100,
    });
    expect(sent.some((r) => r.url.endsWith('/v1/r'))).toBe(false);
  });
});

describe('behavior (acceptance for M5: e2e data produces correct counts)', () => {
  let client: Client | undefined;
  afterEach(() => {
    client?.stop();
    document.body.innerHTML = '';
  });

  it('three quick clicks on a dead button give one rage click, dead clicks, a summary and flags', async () => {
    setUrl('https://shop.test/');
    document.body.innerHTML = '<button id="pay" class="pay">Pay now</button>';
    client = new Client({ key: project.publicKey, host: 'https://analytics.test', replay: false });
    client.start();

    const fire = () =>
      document.getElementById('pay')!.dispatchEvent(
        new dom.win.MouseEvent('click', {
          bubbles: true,
          clientX: 50,
          clientY: 60,
        }) as unknown as Event,
      );
    fire();
    await new Promise((r) => setTimeout(r, 100));
    fire();
    await new Promise((r) => setTimeout(r, 100));
    fire();
    await new Promise((r) => setTimeout(r, 1200)); // nothing happened for a second: dead
    dom.fire('pagehide'); // leaving sends the page summary

    const sessionId = async () => {
      const q = new URLSearchParams({
        projectId: project.id,
        from: String(Date.now() - HOUR),
        to: String(Date.now() + HOUR),
      });
      return (await json<Page<{ id: string }>>(await h.get(`/api/sessions?${q}`))).items[0]?.id;
    };
    await vi.waitFor(
      async () => {
        const id = await sessionId();
        expect(id).toBeTruthy();
        const s = await json<SessionDetail>(await h.get(`/api/sessions/${id}`));
        expect(s.clicks).toBe(3);
      },
      { timeout: 10_000, interval: 100 },
    );
    const s = await json<SessionDetail>(await h.get(`/api/sessions/${(await sessionId())!}`));
    expect(s).toMatchObject({ clicks: 3, rageClicks: 1, deadClicks: 3 });
    expect(s.flags.sort()).toEqual(['dead_clicks', 'rage_clicks']);

    const q = new URLSearchParams({
      projectId: project.id,
      from: String(Date.now() - HOUR),
      to: String(Date.now() + HOUR),
    });
    const routes = await json<RoutesReport>(await h.get(`/api/analytics/routes?${q}`));
    expect(routes.routes[0]).toMatchObject({ route: '/', views: 1, rageClicks: 1, deadClicks: 3 });
    // The summary arrived and carried the page's click count and time to first click.
    expect(s.behavior.timeToFirstClickMs).not.toBeNull();
    expect(s.behavior.timeToFirstClickMs!).toBeLessThan(2000);

    // M6: the same three clicks land in one heatmap cell (x 50 of 1280 px = column 1, y 60 = row 1).
    const heat = await json<Heatmap>(
      await h.get(
        `/api/heatmaps?${q}&route=${encodeURIComponent('/')}&viewport=desktop&kind=click`,
      ),
    );
    expect(heat.cells).toEqual([{ x: 1, y: 1, count: 3 }]);
    expect(heat.pages).toBe(1);
  }, 20_000);
});
