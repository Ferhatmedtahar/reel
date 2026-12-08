// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { Client } from './client.ts';
import { Transport } from './transport.ts';
import type { Batch, InitOptions } from './types.ts';

type FetchCall = { url: string; init: RequestInit; batch: Batch };

const OPTIONS: InitOptions = {
  key: 'pk_test',
  host: 'https://analytics.test',
  flushIntervalMs: 5000,
};

let calls: FetchCall[] = [];
let respond: () => Response | Promise<Response> = () => new Response(null, { status: 202 });
let clients: Client[] = [];

const setUrl = (url: string) =>
  (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL(url);

function boot(options: Partial<InitOptions> = {}): Client {
  const c = new Client({ ...OPTIONS, ...options });
  clients.push(c);
  c.start();
  return c;
}

const types = (b: Batch) => b.events.map((e) => e.type);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  setUrl('https://shop.test/');
  calls = [];
  respond = () => new Response(null, { status: 202 });
  // Real gzip needs real event-loop turns, which fake timers cannot drive. Only the gzip test enables it.
  vi.stubGlobal('CompressionStream', undefined);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init, batch: JSON.parse(init.body as string) as Batch });
      return respond();
    }),
  );
});

afterEach(() => {
  for (const c of clients) c.stop();
  clients = [];
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Object.defineProperty(navigator, 'doNotTrack', { value: null, configurable: true });
});

describe('pageviews', () => {
  it('sends the first pageview within a second, with the batch envelope', async () => {
    boot();
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toHaveLength(1);
    const { url, init, batch } = calls[0]!;
    expect(url).toBe('https://analytics.test/v1/e');
    expect((init.headers as Record<string, string>)['x-project-key']).toBe('pk_test');
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', keepalive: true });
    expect(batch).toMatchObject({
      sdk: { name: '@app/web' },
      user_id: null,
      events: [{ type: 'pageview', url: 'https://shop.test/' }],
    });
    expect(batch.batch_id).toBeTruthy();
    expect(batch.session_id).toBeTruthy();
    expect(batch.anon_id).toBeTruthy();
  });

  it('strips query values and the hash from the url before it is queued', async () => {
    setUrl('https://shop.test/products/42?token=secret&ref=ad#section');
    boot();
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls[0]!.batch.events[0]!.url).toBe('https://shop.test/products/42?token&ref');
    expect(JSON.stringify(calls[0]!.batch)).not.toContain('secret');
  });

  it('records the referrer without its query values', async () => {
    Object.defineProperty(document, 'referrer', {
      value: 'https://search.test/q?term=private',
      configurable: true,
    });
    boot();
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls[0]!.batch.events[0]!.props).toEqual({ referrer: 'https://search.test/q?term' });
    Object.defineProperty(document, 'referrer', { value: '', configurable: true });
  });

  it('follows single page navigation and files time-on-page under the page that was left', async () => {
    boot();
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(2500);
    history.pushState({}, '', '/cart');
    await vi.advanceTimersByTimeAsync(5000);

    const events = calls.flatMap((c) => c.batch.events);
    expect(events.map((e) => [e.type, new URL(e.url).pathname])).toEqual([
      ['pageview', '/'],
      ['interaction_summary', '/'],
      ['pageview', '/cart'],
    ]);
    expect(events[1]!.props.time_on_page_ms).toBe(3500); // 1000 + 2500 ms after the page opened
  });

  it('ignores a navigation that does not change the address (replaceState of the same url)', async () => {
    boot();
    await vi.advanceTimersByTimeAsync(1000);
    history.replaceState({ x: 1 }, '', '/');
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls.flatMap((c) => c.batch.events).filter((e) => e.type === 'pageview')).toHaveLength(
      1,
    );
  });

  it('handles back and forward (popstate)', async () => {
    boot();
    history.pushState({}, '', '/a');
    setUrl('https://shop.test/'); // what the browser does before it fires popstate
    window.dispatchEvent(new Event('popstate'));
    await vi.advanceTimersByTimeAsync(5000);
    const paths = calls
      .flatMap((c) => c.batch.events)
      .filter((e) => e.type === 'pageview')
      .map((e) => new URL(e.url).pathname);
    expect(paths).toEqual(['/', '/a', '/']);
  });

  it('stop() puts the history functions back', () => {
    const push = history.pushState;
    const c = boot();
    expect(history.pushState).not.toBe(push);
    c.stop();
    expect(history.pushState).toBe(push);
  });

  it('applies the route resolver and survives one that throws', async () => {
    boot({ routeResolver: (u) => new URL(u).pathname.replace(/\d+/g, ':n') });
    await vi.advanceTimersByTimeAsync(1000);
    history.pushState({}, '', '/p/7');
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls.flatMap((c) => c.batch.events).at(-1)?.route).toBe('/p/:n');

    boot({
      routeResolver: () => {
        throw new Error('bad resolver');
      },
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls.at(-1)!.batch.events[0]!.route).toBeUndefined();
  });
});

describe('identity', () => {
  it('keeps the anonymous id across page loads, and the session across tabs', async () => {
    boot();
    await vi.advanceTimersByTimeAsync(1000);
    clients.pop()!.stop();
    boot();
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls[1]!.batch.anon_id).toBe(calls[0]!.batch.anon_id);
    expect(calls[1]!.batch.session_id).toBe(calls[0]!.batch.session_id);
  });

  it('starts a new session after 30 minutes without activity, keeping the anonymous id', async () => {
    boot();
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(31 * 60_000);
    history.pushState({}, '', '/later');
    await vi.advanceTimersByTimeAsync(5000);
    const [first, last] = [calls[0]!.batch, calls.at(-1)!.batch];
    expect(last.session_id).not.toBe(first.session_id);
    expect(last.anon_id).toBe(first.anon_id);
  });

  it('identify tags later batches with the user and sends an identify event with traits', async () => {
    const c = boot();
    await vi.advanceTimersByTimeAsync(1000);
    c.identify('user-42', { plan: 'pro' });
    await vi.advanceTimersByTimeAsync(5000);
    const batch = calls.at(-1)!.batch;
    expect(batch.user_id).toBe('user-42');
    expect(batch.events[0]).toMatchObject({
      type: 'identify',
      props: { userId: 'user-42', traits: { plan: 'pro' } },
    });
    expect(batch.anon_id).toBe(calls[0]!.batch.anon_id); // same visitor: history is merged
  });

  it('remembers the user across page loads and reset() forgets everything', async () => {
    const c = boot();
    c.identify('user-42');
    await vi.advanceTimersByTimeAsync(5000);
    const anon = calls.at(-1)!.batch.anon_id;
    c.stop();
    clients.pop();

    const again = boot();
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls.at(-1)!.batch).toMatchObject({ user_id: 'user-42', anon_id: anon });

    again.reset();
    history.pushState({}, '', '/after-logout');
    await vi.advanceTimersByTimeAsync(5000);
    const last = calls.at(-1)!.batch;
    expect(last.user_id).toBeNull();
    expect(last.anon_id).not.toBe(anon);
  });

  it('track and captureException queue custom and error events', async () => {
    const c = boot();
    c.track('checkout_started', { items: 3 });
    c.captureException(new TypeError('boom'), { where: 'cart' });
    await vi.advanceTimersByTimeAsync(5000);
    const events = calls.flatMap((x) => x.batch.events);
    expect(events.find((e) => e.type === 'custom')?.props).toEqual({
      name: 'checkout_started',
      props: { items: 3 },
    });
    const error = events.find((e) => e.type === 'error')!;
    expect(error.props).toMatchObject({
      name: 'TypeError',
      message: 'boom',
      extra: { where: 'cart' },
    });
  });

  it('drops oversized props instead of sending them', async () => {
    const c = boot();
    c.track('big', { blob: 'x'.repeat(20_000) });
    await vi.advanceTimersByTimeAsync(5000);
    const big = calls.flatMap((x) => x.batch.events).find((e) => e.type === 'custom')!;
    expect(big.props).toEqual({});
  });
});

describe('privacy', () => {
  it('sets no cookies and keeps only ids in localStorage', async () => {
    const c = boot();
    c.identify('u');
    await vi.advanceTimersByTimeAsync(5000);
    expect(document.cookie).toBe('');
    expect(Object.keys(localStorage).sort()).toEqual(['_app_anon', '_app_sid', '_app_uid']);
  });

  it('Do Not Track: sends nothing and stores nothing', async () => {
    Object.defineProperty(navigator, 'doNotTrack', { value: '1', configurable: true });
    const c = boot();
    c.track('x');
    c.identify('u');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(0);
    expect(localStorage.length).toBe(0);
  });

  it('respectDoNotTrack: false tracks anyway', async () => {
    Object.defineProperty(navigator, 'doNotTrack', { value: '1', configurable: true });
    boot({ respectDoNotTrack: false });
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toHaveLength(1);
  });

  it('optOut clears stored ids and the queue, stops sending, and sticks across page loads', async () => {
    const c = boot();
    c.track('before');
    c.optOut();
    c.track('after');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(0);
    expect(Object.keys(localStorage)).toEqual(['_app_optout']);

    clients.pop()!.stop();
    boot();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(0);
  });

  it('optIn after optOut resumes with a fresh anonymous id', async () => {
    const c = boot();
    await vi.advanceTimersByTimeAsync(1000);
    const before = calls[0]!.batch.anon_id;
    c.optOut();
    c.optIn();
    await vi.advanceTimersByTimeAsync(5000);
    const after = calls.at(-1)!.batch;
    expect(after.events[0]!.type).toBe('pageview');
    expect(after.anon_id).not.toBe(before);
  });
});

describe('transport', () => {
  it('sends a batch when 50 events are queued, without waiting for the timer', async () => {
    const c = boot();
    await vi.advanceTimersByTimeAsync(1000);
    calls = [];
    for (let i = 0; i < 50; i++) c.track(`e${i}`);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.batch.events).toHaveLength(50);
  });

  it('retries a failed batch with the same batch_id, backing off, then succeeds', async () => {
    let n = 0;
    respond = () =>
      ++n < 3 ? new Response(null, { status: 503 }) : new Response(null, { status: 202 });
    boot();
    await vi.advanceTimersByTimeAsync(1000); // attempt 1 fails
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(10); // still backing off
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(5000);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls.length).toBeGreaterThanOrEqual(3);
    expect(new Set(calls.map((c) => c.batch.batch_id)).size).toBe(1);
    const sent = calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toHaveLength(sent); // delivered, no more retries
  });

  it('retries when the network is down (fetch throws)', async () => {
    let down = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        if (down) throw new TypeError('offline');
        calls.push({ url, init, batch: JSON.parse(init.body as string) as Batch });
        return new Response(null, { status: 202 });
      }),
    );
    boot();
    await vi.advanceTimersByTimeAsync(1000);
    down = false;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(1);
  });

  it('honours Retry-After on 429', async () => {
    let first = true;
    respond = () => {
      if (first) {
        first = false;
        return new Response(null, { status: 429, headers: { 'retry-after': '30' } });
      }
      return new Response(null, { status: 202 });
    };
    boot();
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(11_000);
    expect(calls).toHaveLength(2);
  });

  it('drops a batch the server rejects with 4xx instead of retrying forever', async () => {
    respond = () => new Response('{}', { status: 400 });
    boot();
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(calls).toHaveLength(1);
  });

  it('compresses large batches with gzip', async () => {
    vi.unstubAllGlobals(); // real CompressionStream and real timers for this one
    vi.useRealTimers();
    const seen: { encoding: string | undefined; body: unknown }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        seen.push({
          encoding: (init.headers as Record<string, string>)['content-encoding'],
          body: init.body,
        });
        return new Response(null, { status: 202 });
      }),
    );
    const c = boot();
    for (let i = 0; i < 40; i++) c.track(`event_${i}`, { note: 'x'.repeat(50) });
    await c.flush();
    const big = seen.find((s) => s.encoding === 'gzip');
    expect(big).toBeDefined();
    expect(big!.body).toBeInstanceOf(Blob);
  });

  it('on page leave hands the queue to sendBeacon with the key in the query string', async () => {
    const beacon = vi.fn(() => true);
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true });
    const c = boot();
    c.track('last_words');
    window.dispatchEvent(new Event('pagehide'));
    expect(beacon).toHaveBeenCalledTimes(1);
    const [url, blob] = beacon.mock.calls[0] as unknown as [string, Blob];
    expect(url).toBe('https://analytics.test/v1/e?key=pk_test');
    expect(blob.type).toBe('text/plain');
    const batch = JSON.parse(await blob.text()) as Batch;
    expect(types(batch)).toEqual(['pageview', 'custom', 'interaction_summary']);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(0); // nothing left to send by fetch
  });

  it('caps the queue at 1000 events and drops the oldest', async () => {
    const t = new Transport({
      endpoint: 'https://analytics.test/v1/e',
      key: 'pk_test',
      flushIntervalMs: 5000,
      sdk: { name: 't', version: '0' },
      viewport: () => undefined,
      log: () => {},
    });
    const ctx = { session_id: 's', anon_id: 'a', user_id: null };
    for (let i = 0; i < 1200; i++) {
      t.enqueue(
        { id: `id-${i}`, type: 'custom', ts: i + 1, url: 'https://shop.test/', props: {} },
        ctx,
      );
    }
    expect(t.size).toBe(1000);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls[0]!.batch.events[0]!.id).toBe('id-200'); // the oldest 200 were dropped
    t.stop();
  });
});

describe('public API', () => {
  it('does nothing and never throws before init()', async () => {
    const sdk = await import('./index.ts');
    expect(() => {
      sdk.track('x');
      sdk.identify('u');
      sdk.reset();
      sdk.optOut();
      sdk.optIn();
      sdk.captureException(new Error('e'));
    }).not.toThrow();
    await expect(sdk.flush()).resolves.toBeUndefined();
  });

  it('ignores a second init() and shutdown() lets you start again', async () => {
    const sdk = await import('./index.ts');
    sdk.init(OPTIONS);
    sdk.init({ ...OPTIONS, key: 'pk_other' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toHaveLength(1);
    expect((calls[0]!.init.headers as Record<string, string>)['x-project-key']).toBe('pk_test');
    sdk.shutdown();
    sdk.init({ ...OPTIONS, key: 'pk_other' });
    await vi.advanceTimersByTimeAsync(1000);
    expect((calls.at(-1)!.init.headers as Record<string, string>)['x-project-key']).toBe(
      'pk_other',
    );
    sdk.shutdown();
  });

  it('refuses to start without a key or host', async () => {
    const sdk = await import('./index.ts');
    sdk.init({ key: '', host: 'https://analytics.test' });
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toHaveLength(0);
  });
});

describe('robustness: it must never throw into the host app', () => {
  it('survives localStorage that throws', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const c = boot();
    expect(() => c.track('x')).not.toThrow();
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls.length).toBeGreaterThan(0);
    vi.restoreAllMocks();
  });

  it('survives fetch that throws synchronously', async () => {
    vi.stubGlobal('fetch', () => {
      throw new Error('no fetch for you');
    });
    const c = boot();
    expect(() => c.track('x')).not.toThrow();
    await vi.advanceTimersByTimeAsync(5000);
  });
});
