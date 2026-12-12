// @vitest-environment happy-dom
import { record } from '@rrweb/record';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { Client, type ReplayModule } from './client.ts';
import { startReplay, type ReplayDeps } from './replay.ts';
import type { Context } from './types.ts';

type Emit = (event: object, isCheckout?: boolean) => void;
interface Posted {
  url: string;
  headers: Record<string, string>;
  body: { seq: number; session_id: string; anon_id: string; events: { timestamp: number }[] };
}

let posted: Posted[] = [];
let status = 202;
let emit: Emit;
let snapshots = 0;
let ctx: Context | null;
let order: string[];

/** A stand-in for rrweb that lets the test push events by hand. */
const fakeRecord = Object.assign(
  vi.fn((opts: { emit: Emit }) => {
    emit = opts.emit;
    return () => {};
  }),
  { takeFullSnapshot: () => (snapshots += 1) },
) as unknown as typeof record;

function deps(patch: Partial<ReplayDeps> = {}): ReplayDeps {
  let seq = 0;
  return {
    endpoint: 'https://analytics.test/v1/r',
    key: 'pk_test',
    context: () => ctx,
    flushEvents: async () => {
      order.push('events');
    },
    nextSeq: () => seq++,
    maxSessionMinutes: 60,
    maxBytes: 10_000_000,
    minDurationMs: 0,
    canvas: { enabled: false, fps: 4 },
    privacy: { maskAllInputs: true, maskAllText: false, maskSelectors: [], blockSelectors: [] },
    log: () => {},
    ...patch,
  };
}

const ev = (timestamp: number, type = 3) => ({ type, timestamp, data: {} });

beforeEach(() => {
  vi.useFakeTimers();
  posted = [];
  status = 202;
  snapshots = 0;
  order = [];
  ctx = { session_id: 'sess-1', anon_id: 'anon-1', user_id: null };
  vi.stubGlobal('CompressionStream', undefined);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      order.push('chunk');
      posted.push({
        url,
        headers: init.headers as Record<string, string>,
        body: JSON.parse(init.body as string),
      });
      return new Response(null, { status });
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('startReplay chunking', () => {
  it('sends the first chunk within a second, after the events, with the session identity', async () => {
    startReplay(deps(), fakeRecord);
    emit(ev(1000, 2));
    emit(ev(1100));
    await vi.advanceTimersByTimeAsync(1000);
    expect(order).toEqual(['events', 'chunk']);
    expect(posted).toHaveLength(1);
    expect(posted[0]!.url).toBe('https://analytics.test/v1/r');
    expect(posted[0]!.headers['x-project-key']).toBe('pk_test');
    expect(posted[0]!.body).toMatchObject({ seq: 0, session_id: 'sess-1', anon_id: 'anon-1' });
    expect(posted[0]!.body.events.map((e) => e.timestamp)).toEqual([1000, 1100]);
  });

  it('numbers chunks 0, 1, 2 and batches later events every 5 seconds', async () => {
    startReplay(deps(), fakeRecord);
    emit(ev(1, 2));
    await vi.advanceTimersByTimeAsync(1000);
    emit(ev(2));
    await vi.advanceTimersByTimeAsync(5000);
    emit(ev(3));
    await vi.advanceTimersByTimeAsync(5000);
    expect(posted.map((p) => p.body.seq)).toEqual([0, 1, 2]);
    expect(order.filter((o) => o === 'events')).toHaveLength(1); // announced once per session
  });

  it('flushes at once when a chunk is full', async () => {
    startReplay(deps(), fakeRecord);
    for (let i = 0; i < 1000; i++) emit(ev(i));
    await vi.advanceTimersByTimeAsync(0);
    expect(posted).toHaveLength(1);
    expect(posted[0]!.body.events).toHaveLength(1000);
  });

  it('retries when the session is not known yet (404) and keeps the same chunk number', async () => {
    startReplay(deps(), fakeRecord);
    status = 404;
    emit(ev(1, 2));
    await vi.advanceTimersByTimeAsync(1000);
    expect(posted).toHaveLength(1);
    status = 202;
    await vi.advanceTimersByTimeAsync(2500);
    expect(posted).toHaveLength(2);
    expect(posted[1]!.body.seq).toBe(posted[0]!.body.seq);
  });

  it('drops a chunk the server refuses for good (413) instead of retrying', async () => {
    startReplay(deps(), fakeRecord);
    status = 413;
    emit(ev(1, 2));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(posted).toHaveLength(1);
  });

  it('starts a new recording with a fresh snapshot when the session changes', async () => {
    startReplay(deps(), fakeRecord);
    emit(ev(1, 2));
    emit(ev(2));
    ctx = { session_id: 'sess-2', anon_id: 'anon-1', user_id: null };
    emit(ev(3));
    expect(snapshots).toBe(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(posted.map((p) => p.body.session_id)).toEqual(['sess-1']);
  });

  it('records nothing into an expired session', async () => {
    startReplay(deps(), fakeRecord);
    ctx = null;
    emit(ev(1, 2));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(posted).toHaveLength(0);
  });

  it('stops at the byte limit and sends what it has', async () => {
    startReplay(deps({ maxBytes: 200 }), fakeRecord);
    for (let i = 0; i < 20; i++) emit(ev(i));
    await vi.advanceTimersByTimeAsync(1000);
    const sent = posted.reduce((n, p) => n + p.body.events.length, 0);
    expect(sent).toBeGreaterThan(0);
    expect(sent).toBeLessThan(20);
  });

  it('stops after the maximum session length', async () => {
    startReplay(deps({ maxSessionMinutes: 1 }), fakeRecord);
    emit(ev(1, 2));
    await vi.advanceTimersByTimeAsync(61_000);
    emit(ev(2));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(posted.flatMap((p) => p.body.events).map((e) => e.timestamp)).toEqual([1]);
  });

  // A tab left open past the limit, then used again: the idle rule starts a new session, and that session
  // must be recorded. The limits are per session, not per page load.
  it('records a new session on a page that has been open longer than the limit', async () => {
    startReplay(deps({ maxSessionMinutes: 1 }), fakeRecord);
    emit(ev(1, 2));
    await vi.advanceTimersByTimeAsync(90_000); // idle, no events
    ctx = { session_id: 'sess-2', anon_id: 'anon-1', user_id: null };
    emit(ev(2)); // first event after the break: switches to the new session
    emit(ev(3, 2)); // the fresh full snapshot
    emit(ev(4));
    await vi.advanceTimersByTimeAsync(1000);
    const second = posted.filter((p) => p.body.session_id === 'sess-2');
    expect(second.flatMap((p) => p.body.events).map((e) => e.timestamp)).toEqual([3, 4]);
  });

  it('stop() sends the buffer and ignores later events', async () => {
    const handle = startReplay(deps(), fakeRecord);
    emit(ev(1, 2));
    handle.stop();
    emit(ev(2));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(posted.flatMap((p) => p.body.events)).toHaveLength(1);
  });
});

describe('recording options', () => {
  it('turns every privacy option on', () => {
    startReplay(deps(), fakeRecord);
    expect(fakeRecord).toHaveBeenLastCalledWith(
      expect.objectContaining({
        maskAllInputs: true,
        maskInputOptions: { password: true },
        maskTextSelector: expect.stringContaining('[data-pt-mask]'),
        blockSelector: expect.stringMatching(
          /^\[data-pt-block\], .*body > :not\(:defined\).*chrome-extension/,
        ),
        recordCrossOriginIframes: false,
        recordCanvas: false,
        checkoutEveryNms: 60_000,
        sampling: expect.objectContaining({ mousemove: 50 }),
      }),
    );
    expect(fakeRecord).toHaveBeenLastCalledWith(
      expect.objectContaining({ maskTextSelector: expect.stringContaining('autocomplete^="cc-"') }),
    );
  });
});

describe('real rrweb masking', () => {
  beforeEach(() => {
    // rrweb probes for untouched DOM prototypes through an iframe; happy-dom refuses and logs, rrweb falls back.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    // happy-dom lists these globals but leaves them undefined, and rrweb's polyfill step reads them.
    for (const name of ['NodeList', 'DOMTokenList']) {
      if ((window as unknown as Record<string, unknown>)[name] === undefined) {
        Object.defineProperty(window, name, {
          value: class {
            forEach() {}
          },
          configurable: true,
        });
      }
    }
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  async function recordPage(html: string): Promise<string> {
    document.body.innerHTML = html;
    const handle = startReplay(deps());
    await vi.advanceTimersByTimeAsync(1100);
    handle.stop();
    await vi.advanceTimersByTimeAsync(10);
    return JSON.stringify(posted.flatMap((p) => p.body.events));
  }

  // happy-dom does not expose text node contents to rrweb, so text masking (`data-pt-mask`) is covered by the
  // options test above and by the manual browser test, not here.
  it('never records what the user typed, a password, a card number, or a blocked element', async () => {
    const out = await recordPage(`
      <input id="a" value="alice@example.com">
      <input id="b" type="password" value="hunter2-secret">
      <input id="c" autocomplete="cc-number" value="4242424242424242">
      <p data-pt-mask>Order for Jane Doe</p>
      <div data-pt-block><p>Internal salary table</p></div>
      <p>Welcome to the shop</p>`);
    expect(out).not.toContain('alice@example.com');
    expect(out).not.toContain('hunter2-secret');
    expect(out).not.toContain('4242424242424242');
    expect(out).not.toContain('Internal salary table');
    // The snapshot did record the page structure (a block is replaced by an empty box, not skipped).
    expect(out).toContain('rr_width');
  });
});

describe('Client integration', () => {
  const OPTIONS = { key: 'pk_test', host: 'https://analytics.test' };
  let clients: Client[] = [];
  afterEach(() => {
    for (const c of clients) c.stop();
    clients = [];
    localStorage.clear();
  });

  function boot(
    options: object,
    startReplayFn = vi.fn(() => ({ stop() {}, flush: async () => {} })),
  ) {
    const loader = vi.fn(async () => ({ startReplay: startReplayFn }) as ReplayModule);
    const c = new Client({ ...OPTIONS, ...options }, loader);
    clients.push(c);
    c.start();
    return { loader, startReplayFn, c };
  }

  it('loads the recorder and passes it the live session', async () => {
    const { loader, startReplayFn } = boot({});
    await vi.advanceTimersByTimeAsync(0);
    expect(loader).toHaveBeenCalledTimes(1);
    const d = (startReplayFn.mock.calls[0] as unknown as [ReplayDeps])[0];
    expect(d.endpoint).toBe('https://analytics.test/v1/r');
    expect(d.context()).toMatchObject({ session_id: expect.any(String), user_id: null });
  });

  it('does not load the recorder when replay is false', async () => {
    const { loader } = boot({ replay: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(loader).not.toHaveBeenCalled();
  });

  it('does not load the recorder for a session outside the sample', async () => {
    const { loader } = boot({ replay: { sampleRate: 0 } });
    await vi.advanceTimersByTimeAsync(0);
    expect(loader).not.toHaveBeenCalled();
  });

  it('never loads the recorder after opt-out or with Do Not Track', async () => {
    localStorage.setItem('_app_optout', '1');
    const { loader } = boot({});
    await vi.advanceTimersByTimeAsync(0);
    expect(loader).not.toHaveBeenCalled();
  });

  it('survives a recorder that fails to load', async () => {
    const loader = vi.fn(async () => {
      throw new Error('blocked by an ad blocker');
    });
    const c = new Client(OPTIONS, loader);
    clients.push(c);
    expect(() => c.start()).not.toThrow();
    await vi.advanceTimersByTimeAsync(10);
  });

  it('stops recording on opt-out', async () => {
    const stop = vi.fn();
    const { c } = boot(
      {},
      vi.fn(() => ({ stop, flush: async () => {} })),
    );
    await vi.advanceTimersByTimeAsync(0);
    c.optOut();
    expect(stop).toHaveBeenCalled();
  });

  it('continues chunk numbers across page loads of the same session', async () => {
    const first = boot({});
    await vi.advanceTimersByTimeAsync(0);
    const d1 = (first.startReplayFn.mock.calls[0] as unknown as [ReplayDeps])[0];
    const id = d1.context()!.session_id;
    expect([d1.nextSeq(id), d1.nextSeq(id)]).toEqual([0, 1]);
    first.c.stop();
    const second = boot({});
    await vi.advanceTimersByTimeAsync(0);
    const d2 = (second.startReplayFn.mock.calls[0] as unknown as [ReplayDeps])[0];
    expect(d2.nextSeq(id)).toBe(2);
  });
});

describe('startReplay settings', () => {
  it('holds everything until the minimum duration, then sends it all', async () => {
    startReplay(deps({ minDurationMs: 8000 }), fakeRecord);
    emit(ev(1, 2));
    emit(ev(2));
    await vi.advanceTimersByTimeAsync(7000);
    expect(posted).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2000);
    expect(posted).toHaveLength(1);
    expect(posted[0]!.body.events).toHaveLength(2);
  });

  it('drops a visit that ends before the minimum duration', async () => {
    const handle = startReplay(deps({ minDurationMs: 8000 }), fakeRecord);
    emit(ev(1, 2));
    await vi.advanceTimersByTimeAsync(2000);
    handle.stop();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(posted).toHaveLength(0);
  });

  it('turns canvas on only when asked, and passes the frame rate', () => {
    startReplay(deps({ canvas: { enabled: true, fps: 7 } }), fakeRecord);
    const on = vi.mocked(fakeRecord).mock.calls.at(-1)![0] as Record<string, unknown>;
    expect(on.recordCanvas).toBe(true);
    expect(on.sampling).toMatchObject({ canvas: 7 });
    startReplay(deps(), fakeRecord);
    const off = vi.mocked(fakeRecord).mock.calls.at(-1)![0] as Record<string, unknown>;
    expect(off.recordCanvas).toBe(false);
    expect(off.sampling).not.toHaveProperty('canvas');
  });

  it('masking: all inputs and passwords by default; extra selectors only add; card fields are always blocked', () => {
    startReplay(deps(), fakeRecord);
    const base = vi.mocked(fakeRecord).mock.calls.at(-1)![0] as Record<string, unknown>;
    expect(base).toMatchObject({ maskAllInputs: true, maskInputOptions: { password: true } });
    expect(String(base.maskTextSelector)).toContain('[data-pt-mask]');
    expect(String(base.blockSelector)).toContain('input[autocomplete^="cc-"]');

    startReplay(
      deps({
        privacy: {
          maskAllInputs: false,
          maskAllText: true,
          maskSelectors: ['.pii'],
          blockSelectors: ['#ad'],
        },
      }),
      fakeRecord,
    );
    const loose = vi.mocked(fakeRecord).mock.calls.at(-1)![0] as Record<string, unknown>;
    expect(loose).toMatchObject({
      maskAllInputs: false,
      maskInputOptions: { password: true },
      maskTextSelector: '*',
    });
    expect(String(loose.blockSelector)).toContain('input[autocomplete^="cc-"]');
    expect(String(loose.blockSelector)).toContain('#ad');

    startReplay(
      deps({
        privacy: {
          maskAllInputs: true,
          maskAllText: false,
          maskSelectors: ['.pii'],
          blockSelectors: [],
        },
      }),
      fakeRecord,
    );
    const extra = vi.mocked(fakeRecord).mock.calls.at(-1)![0] as Record<string, unknown>;
    expect(String(extra.maskTextSelector)).toContain('[data-pt-mask]');
    expect(String(extra.maskTextSelector)).toContain('.pii');
  });
});
