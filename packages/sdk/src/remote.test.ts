// @vitest-environment happy-dom
import { DEFAULT_RECORDING_CONFIG, type RecordingConfig } from '@app/shared';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vite-plus/test';
import { Client, type ReplayModule } from './client.ts';
import { cachedConfig, CONFIG_KEY, DEFAULT_REMOTE, matchesUrl, withDefaults } from './remote.ts';
import { createStore } from './storage.ts';
import type { ReplayDeps } from './replay.ts';
import type { Batch, InitOptions } from './types.ts';

const HOST = 'https://analytics.test';
let served: unknown;
let configStatus = 200;
let batches: Batch[] = [];
let clients: Client[] = [];
let handle: { stop: Mock<() => void>; flush: Mock<() => Promise<void>> };
let started: ReplayDeps[] = [];

const setUrl = (url: string) =>
  (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL(url);
const config = (patch: Partial<RecordingConfig>): RecordingConfig => ({
  ...DEFAULT_RECORDING_CONFIG,
  ...patch,
});
const settle = () => vi.advanceTimersByTimeAsync(10);
const types = () => batches.flatMap((b) => b.events.map((e) => e.type));

async function boot(options: Partial<InitOptions> = {}): Promise<Client> {
  const loader = async (): Promise<ReplayModule> => ({
    startReplay(deps) {
      started.push(deps);
      return handle;
    },
  });
  const c = new Client({ key: 'pk_test', host: HOST, flushIntervalMs: 1000, ...options }, loader);
  clients.push(c);
  c.start();
  await settle();
  return c;
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  setUrl('https://shop.test/');
  served = DEFAULT_RECORDING_CONFIG;
  configStatus = 200;
  batches = [];
  started = [];
  handle = { stop: vi.fn<() => void>(), flush: vi.fn<() => Promise<void>>(async () => {}) };
  vi.stubGlobal('CompressionStream', undefined);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).startsWith(`${HOST}/v1/config`)) {
        return configStatus === 200
          ? new Response(JSON.stringify(served), { status: 200 })
          : new Response(null, { status: configStatus });
      }
      if (String(url).startsWith(`${HOST}/v1/e`)) {
        batches.push(JSON.parse(init!.body as string) as Batch);
        return new Response(null, { status: 202 });
      }
      return new Response('ok', { status: 200 });
    }),
  );
});

afterEach(() => {
  for (const c of clients) c.stop();
  clients = [];
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('settings helpers', () => {
  it('the SDK defaults are the same as the server defaults', () => {
    const { retention: _retention, ...forBrowsers } = DEFAULT_RECORDING_CONFIG;
    expect(DEFAULT_REMOTE).toEqual(forBrowsers);
  });

  it('fills missing fields from the defaults, group by group, and ignores garbage', () => {
    const c = withDefaults({ canvas: { enabled: true }, conditions: { sampleRate: 0.5 } });
    expect(c.canvas).toEqual({ enabled: true, fps: 4 });
    expect(c.conditions).toMatchObject({ sampleRate: 0.5, maxSessionMinutes: 60 });
    expect(withDefaults(null)).toEqual(DEFAULT_REMOTE);
    expect(withDefaults('nope')).toEqual(DEFAULT_REMOTE);
    const store = createStore();
    store.set(CONFIG_KEY, '{not json');
    expect(cachedConfig(store)).toEqual(DEFAULT_REMOTE);
  });

  it('matches by contains, with * as a wildcard, and never as a regex', () => {
    const url = 'https://shop.test/checkout/42?step=pay';
    expect(matchesUrl(['/checkout'], url)).toBe(true);
    expect(matchesUrl(['/cart'], url)).toBe(false);
    expect(matchesUrl(['shop.test/*/42'], url)).toBe(true);
    expect(matchesUrl(['/checkout/*?step=pay'], url)).toBe(true);
    expect(matchesUrl(['sh.p'], url)).toBe(false); // a dot is a dot, not any character
    expect(matchesUrl(['(a+)+$*'], url)).toBe(false); // no regex features, so no catastrophic backtracking
    expect(matchesUrl([], url)).toBe(false);
  });
});

describe('recording', () => {
  it('records with the default settings and passes masking and canvas options to the recorder', async () => {
    await boot();
    expect(started).toHaveLength(1);
    expect(started[0]).toMatchObject({
      canvas: { enabled: false },
      minDurationMs: 0,
      maxSessionMinutes: 60,
      privacy: { maskAllInputs: true, maskAllText: false },
    });
  });

  it('does nothing when the dashboard turns recording off', async () => {
    served = config({ recordSessions: false });
    await boot();
    expect(started).toHaveLength(0);
    expect(types()).not.toContain('error');
  });

  it('the page code can turn recording off, but cannot turn on what the dashboard turned off', async () => {
    await boot({ replay: false });
    expect(started).toHaveLength(0);
    served = config({ recordSessions: false });
    clients.pop()!.stop();
    await boot({ replay: {} });
    expect(started).toHaveLength(0);
  });

  it('sampling takes the lower of the dashboard and the code', async () => {
    served = config({ conditions: { ...DEFAULT_RECORDING_CONFIG.conditions, sampleRate: 0 } });
    await boot({ replay: { sampleRate: 1 } });
    expect(started).toHaveLength(0);
  });

  it('passes canvas, masking, minimum duration and the session limit through', async () => {
    served = config({
      canvas: { enabled: true, fps: 8 },
      privacy: {
        maskAllInputs: false,
        maskAllText: true,
        maskSelectors: ['.pii'],
        blockSelectors: ['#ad'],
      },
      conditions: {
        ...DEFAULT_RECORDING_CONFIG.conditions,
        minDurationSeconds: 7,
        maxSessionMinutes: 5,
      },
    });
    await boot({ replay: { maxSessionMinutes: 30 } });
    expect(started[0]).toMatchObject({
      canvas: { enabled: true, fps: 8 },
      privacy: {
        maskAllInputs: false,
        maskAllText: true,
        maskSelectors: ['.pii'],
        blockSelectors: ['#ad'],
      },
      minDurationMs: 7000,
      maxSessionMinutes: 5,
    });
  });

  it('never records on a blocked URL, starts when the visitor leaves it, and stops when they return', async () => {
    served = config({
      conditions: { ...DEFAULT_RECORDING_CONFIG.conditions, urlBlock: ['/admin'] },
    });
    setUrl('https://shop.test/admin/users');
    await boot();
    expect(started).toHaveLength(0);
    history.pushState({}, '', '/products');
    await settle();
    expect(started).toHaveLength(1);
    history.pushState({}, '', '/admin');
    await settle();
    expect(handle.stop).toHaveBeenCalledTimes(1);
  });

  it('with URL triggers, waits for a matching page and then keeps recording for the session', async () => {
    served = config({
      conditions: { ...DEFAULT_RECORDING_CONFIG.conditions, urlAllow: ['/checkout'] },
    });
    await boot();
    expect(started).toHaveLength(0);
    history.pushState({}, '', '/checkout/1');
    await settle();
    expect(started).toHaveLength(1);
    history.pushState({}, '', '/thanks');
    await settle();
    expect(handle.stop).not.toHaveBeenCalled();
  });

  it('with event triggers, starts when a matching event is tracked, not before', async () => {
    served = config({
      conditions: { ...DEFAULT_RECORDING_CONFIG.conditions, eventTriggers: ['checkout_started'] },
    });
    const c = await boot();
    c.track('something_else');
    await settle();
    expect(started).toHaveLength(0);
    c.track('checkout_started');
    await settle();
    expect(started).toHaveLength(1);
  });

  it('a failed settings request falls back to the defaults and still records', async () => {
    configStatus = 500;
    await boot();
    expect(started).toHaveLength(1);
  });

  it('keeps the last good settings for the next page load when the server cannot be reached', async () => {
    served = config({ canvas: { enabled: true, fps: 6 } });
    await boot();
    clients.pop()!.stop();
    started = [];
    configStatus = 503;
    await boot();
    expect(started[0]).toMatchObject({ canvas: { enabled: true, fps: 6 } });
  });
});

describe('logs and network', () => {
  it('sends the console levels the dashboard lists', async () => {
    served = config({ consoleLogs: { enabled: true, levels: ['error', 'info'] } });
    const spy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.setItem(CONFIG_KEY, JSON.stringify(served)); // levels are read from the saved copy at start
    await boot();
    console.info('hello');
    console.warn('quiet');
    await vi.advanceTimersByTimeAsync(1500);
    const logs = batches.flatMap((b) => b.events).filter((e) => e.type === 'log');
    expect(logs.map((l) => l.props.level)).toEqual(['info']);
    spy.mockRestore();
    warn.mockRestore();
  });

  it('sends no console logs when the dashboard turns them off', async () => {
    served = config({ consoleLogs: { enabled: false, levels: ['error'] } });
    localStorage.setItem(CONFIG_KEY, JSON.stringify(served));
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    await boot();
    console.error('boom');
    await vi.advanceTimersByTimeAsync(1500);
    expect(types()).not.toContain('log');
    err.mockRestore();
  });

  it('skips request timings when the dashboard turns them off, and for ignored URLs', async () => {
    served = config({ network: { ...DEFAULT_RECORDING_CONFIG.network, ignoreUrls: ['/healthz'] } });
    await boot();
    await fetch('/healthz');
    await fetch('/api/cart');
    await vi.advanceTimersByTimeAsync(1500);
    const reqs = batches.flatMap((b) => b.events).filter((e) => e.type === 'request');
    expect(reqs.map((r) => String(r.props.target))).toEqual(['https://shop.test/api/cart']);

    clients.pop()!.stop();
    batches = [];
    served = config({ network: { ...DEFAULT_RECORDING_CONFIG.network, timings: false } });
    await boot();
    await fetch('/api/cart');
    await vi.advanceTimersByTimeAsync(1500);
    expect(types()).not.toContain('request');
  });

  const lastRequest = () =>
    batches
      .flatMap((b) => b.events)
      .filter((e) => e.type === 'request')
      .at(-1)!.props;

  it('sends no headers or bodies unless the project switched them on', async () => {
    await boot();
    await fetch('/api/cart', {
      method: 'POST',
      headers: { 'x-plan': 'pro' },
      body: '{"a":1}',
    });
    await vi.advanceTimersByTimeAsync(1500);
    const p = lastRequest();
    for (const k of ['req_headers', 'res_headers', 'req_body', 'res_body']) {
      expect(p).not.toHaveProperty(k);
    }
  });

  it('captures cleaned headers and bodies for the parts that are on', async () => {
    served = config({
      network: { ...DEFAULT_RECORDING_CONFIG.network, headers: true, requestBody: true },
    });
    await boot();
    await fetch('/api/cart', {
      method: 'POST',
      headers: { 'x-plan': 'pro', authorization: 'Bearer abc.def-ghi_123' },
      body: JSON.stringify({ email: 'ada@example.com', password: 'hunter2' }),
    });
    await vi.advanceTimersByTimeAsync(1500);
    const p = lastRequest();
    expect(p.req_headers).toMatchObject({ 'x-plan': 'pro', authorization: '[redacted]' });
    // Bodies are scrubbed by the server; the browser only cuts them to size.
    expect(JSON.parse(String(p.req_body))).toEqual({
      email: 'ada@example.com',
      password: 'hunter2',
    });
    expect(p).not.toHaveProperty('res_body');
  });

  it('reads a text response body without disturbing the caller', async () => {
    served = config({
      network: { ...DEFAULT_RECORDING_CONFIG.network, responseBody: true },
    });
    await boot();
    const res = await fetch('/api/cart');
    expect(await res.text()).toBe('ok');
    await vi.advanceTimersByTimeAsync(1500);
    expect(lastRequest().res_body).toBe('ok');
  });
});
