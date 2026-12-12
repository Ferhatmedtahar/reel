// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { Client } from './client.ts';
import type { Batch, InitOptions, WireEvent } from './types.ts';

const OPTIONS: InitOptions = { key: 'pk_test', host: 'https://analytics.test' };
const INGEST = 'https://analytics.test/v1/e';

let batches: Batch[] = [];
/** Requests the page made, as the network would see them. */
let pageCalls: { url: string; headers: Headers }[] = [];
let pageResponse: () => Response | Promise<Response> = () => new Response('ok', { status: 200 });
let clients: Client[] = [];

const setUrl = (url: string) =>
  (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL(url);

function boot(options: Partial<InitOptions> = {}): Client {
  const c = new Client({ ...OPTIONS, ...options });
  clients.push(c);
  c.start();
  return c;
}

const events = (type: WireEvent['type']) =>
  batches.flatMap((b) => b.events).filter((e) => e.type === type);
const flushAll = () => vi.advanceTimersByTimeAsync(5000);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  setUrl('https://shop.test/cart');
  batches = [];
  pageCalls = [];
  pageResponse = () => new Response('ok', { status: 200 });
  vi.stubGlobal('CompressionStream', undefined);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === INGEST) {
        batches.push(JSON.parse(init!.body as string) as Batch);
        return new Response(null, { status: 202 });
      }
      // The SDK reads its settings from the server on start; that is not a call the page made.
      if (url.includes('/v1/config')) return new Response(null, { status: 404 });
      pageCalls.push({ url, headers: new Headers(init?.headers) });
      return pageResponse();
    }),
  );
});

afterEach(() => {
  for (const c of clients) c.stop();
  clients = [];
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const throwError = (error: Error) =>
  window.dispatchEvent(new ErrorEvent('error', { message: error.message, error }));

describe('error capture', () => {
  it('reports an uncaught error with its name, message, stack and source', async () => {
    boot();
    const err = new TypeError('x is undefined');
    err.stack = 'TypeError: x is undefined\n    at renderCart (https://shop.test/a.js:1:2)';
    throwError(err);
    await flushAll();
    expect(events('error')).toHaveLength(1);
    expect(events('error')[0]!.props).toMatchObject({
      name: 'TypeError',
      message: 'x is undefined',
      source: 'window.onerror',
    });
    expect(String(events('error')[0]!.props.stack)).toContain('renderCart');
  });

  it('reports unhandled rejections, with an Error or with a plain value', async () => {
    boot();
    const reject = (reason: unknown) => {
      const ev = new Event('unhandledrejection') as Event & { reason: unknown };
      ev.reason = reason;
      window.dispatchEvent(ev);
    };
    reject(new RangeError('too big'));
    reject('just a string');
    reject({ code: 42 });
    await flushAll();
    expect(events('error').map((e) => [e.props.name, e.props.message, e.props.source])).toEqual([
      ['RangeError', 'too big', 'unhandledrejection'],
      ['UnhandledRejection', 'just a string', 'unhandledrejection'],
      ['UnhandledRejection', '{"code":42}', 'unhandledrejection'],
    ]);
  });

  it('ignores failed resource loads and opaque cross-origin "Script error."', async () => {
    boot();
    window.dispatchEvent(new Event('error')); // an <img> that failed to load
    window.dispatchEvent(new ErrorEvent('error', { message: 'Script error.' }));
    await flushAll();
    expect(events('error')).toHaveLength(0);
  });

  it('stops after 20 errors a minute so a render loop cannot flood', async () => {
    boot();
    for (let i = 0; i < 100; i++) throwError(new Error(`loop ${i}`));
    await flushAll();
    expect(events('error')).toHaveLength(20);
    await vi.advanceTimersByTimeAsync(61_000);
    throwError(new Error('later'));
    await flushAll();
    expect(events('error')).toHaveLength(21);
  });

  it('console.error is only reported when asked for, and still reaches the console', async () => {
    const original = vi.spyOn(console, 'error').mockImplementation(() => {});
    boot();
    console.error('quiet');
    await flushAll();
    expect(events('error')).toHaveLength(0);
    clients.pop()!.stop();

    boot({ captureConsole: true });
    console.error('Payment failed', 402);
    await flushAll();
    expect(events('error')[0]!.props).toMatchObject({
      name: 'ConsoleError',
      message: 'Payment failed 402',
      source: 'console',
    });
    expect(original).toHaveBeenCalledWith('Payment failed', 402);
    original.mockRestore();
  });

  it('errors: false turns capture off, and stop() removes the listeners', async () => {
    boot({ errors: false });
    throwError(new Error('nope'));
    await flushAll();
    expect(events('error')).toHaveLength(0);
    clients.pop()!.stop();

    const c = boot();
    c.stop();
    clients.pop();
    throwError(new Error('after stop'));
    await flushAll();
    expect(events('error')).toHaveLength(0);
  });

  it('captureException goes through the same path and honours opt-out', async () => {
    const c = boot();
    c.captureException(new Error('handled'), { where: 'cart' });
    c.optOut();
    c.captureException(new Error('after opt out'));
    await flushAll();
    expect(events('error')).toHaveLength(0); // the opt-out cleared the queue
  });
});

describe('console capture', () => {
  it('sends console.error and console.warn as logs by default, and still prints them', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    boot();
    console.error('Payment failed', 402);
    console.warn({ retry: true });
    console.info('not sent');
    await flushAll();
    expect(events('log').map((e) => e.props)).toEqual([
      { level: 'error', message: 'Payment failed 402' },
      { level: 'warn', message: '{"retry":true}' },
    ]);
    expect(err).toHaveBeenCalledWith('Payment failed', 402);
    expect(info).toHaveBeenCalledWith('not sent');
    err.mockRestore();
    warn.mockRestore();
    info.mockRestore();
  });

  it('sends more levels when asked, maps log to info, and cuts long messages', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    boot({ console: ['log'] });
    console.log('x'.repeat(5000));
    await flushAll();
    const [e] = events('log');
    expect(e!.props.level).toBe('info');
    expect((e!.props.message as string).length).toBe(1024);
    log.mockRestore();
  });

  it('console: false leaves the console alone, and stop() restores it', () => {
    const before = console.warn;
    const c = boot({ console: false });
    expect(console.warn).toBe(before);
    c.stop();
    clients.pop();
    const d = boot();
    expect(console.warn).not.toBe(before);
    d.stop();
    clients.pop();
    expect(console.warn).toBe(before);
  });

  it('stops after 60 logs a minute', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    boot();
    for (let i = 0; i < 100; i++) console.warn(`w${i}`);
    await flushAll();
    expect(events('log')).toHaveLength(60);
    warn.mockRestore();
  });

  it('does not feed on its own debug output', async () => {
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
    boot({ console: ['debug'], debug: true });
    console.debug('app says hi');
    await flushAll();
    expect(events('log').map((e) => e.props.message)).toEqual(['app says hi']);
    debug.mockRestore();
  });
});

describe('network capture', () => {
  it('records method, path without query values, status and duration, and returns the response untouched', async () => {
    boot();
    const res = await fetch('https://shop.test/api/orders/7?token=secret', { method: 'post' });
    expect(await res.text()).toBe('ok');
    await flushAll();
    const [req] = events('request');
    expect(req!.props).toMatchObject({
      method: 'POST',
      target: 'https://shop.test/api/orders/7?token',
      status: 200,
    });
    expect(typeof req!.props.duration_ms).toBe('number');
    expect(JSON.stringify(batches)).not.toContain('secret');
  });

  it('adds traceparent and x-request-id to same-origin requests and records the same id', async () => {
    boot();
    await fetch('/api/cart');
    await flushAll();
    const sent = pageCalls[0]!.headers;
    expect(sent.get('traceparent')).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
    const requestId = sent.get('x-request-id');
    expect(requestId).toBeTruthy();
    expect(events('request')[0]!.props).toMatchObject({ request_id: requestId });
    expect(String(events('request')[0]!.props.trace_id)).toBe(
      sent.get('traceparent')!.split('-')[1],
    );
  });

  it('never adds headers to third-party origins, unless they are listed', async () => {
    boot();
    await fetch('https://api.stripe.test/v1/charges');
    expect(pageCalls[0]!.headers.get('traceparent')).toBeNull();
    expect(pageCalls[0]!.headers.get('x-request-id')).toBeNull();
    clients.pop()!.stop();

    boot({ tracePropagationTargets: ['https://api.stripe.test', /\/internal\//] });
    await fetch('https://api.stripe.test/v1/charges');
    expect(pageCalls[1]!.headers.get('traceparent')).toBeTruthy();
  });

  it('keeps headers the app set itself and does not overwrite its own request id', async () => {
    boot();
    await fetch('/api/x', { headers: { authorization: 'Bearer abc', 'x-request-id': 'mine' } });
    expect(pageCalls[0]!.headers.get('authorization')).toBe('Bearer abc');
    expect(pageCalls[0]!.headers.get('x-request-id')).toBe('mine');
  });

  it('records a failed request as status 0 and still rejects for the caller', async () => {
    boot();
    pageResponse = () => Promise.reject(new TypeError('Failed to fetch'));
    await expect(fetch('/api/down')).rejects.toThrow('Failed to fetch');
    await flushAll();
    expect(events('request')[0]!.props).toMatchObject({ status: 0 });
  });

  it('does not record the SDK own ingest calls', async () => {
    boot();
    await flushAll();
    await flushAll();
    expect(events('request')).toHaveLength(0);
  });

  it('a failed request shortly before an error is linked to it by request id', async () => {
    boot();
    pageResponse = () => new Response('nope', { status: 500 });
    await fetch('/api/checkout');
    throwError(new Error('Checkout failed'));
    await flushAll();
    expect(events('error')[0]!.props.request_id).toBe(events('request')[0]!.props.request_id);
  });

  it('network: false leaves fetch alone', async () => {
    const before = globalThis.fetch;
    boot({ network: false });
    expect(globalThis.fetch).toBe(before);
    await fetch('/api/x');
    await flushAll();
    expect(events('request')).toHaveLength(0);
  });

  it('stop() puts fetch back', () => {
    const before = globalThis.fetch;
    const c = boot();
    expect(globalThis.fetch).not.toBe(before);
    c.stop();
    expect(globalThis.fetch).toBe(before);
  });

  it('wraps XMLHttpRequest the same way', async () => {
    class FakeXhr {
      status = 0;
      headers: Record<string, string> = {};
      private listeners: (() => void)[] = [];
      open(_method: string, _url: string) {}
      setRequestHeader(k: string, v: string) {
        this.headers[k] = v;
      }
      addEventListener(_t: string, fn: () => void) {
        this.listeners.push(fn);
      }
      send() {
        this.status = 503;
        for (const l of this.listeners) l();
      }
    }
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    boot();
    const x = new FakeXhr();
    x.open('get', '/api/legacy?a=1');
    x.send();
    await flushAll();
    expect(x.headers.traceparent).toMatch(/^00-/);
    expect(events('request')[0]!.props).toMatchObject({
      method: 'GET',
      target: 'https://shop.test/api/legacy?a',
      status: 503,
    });
  });
});
