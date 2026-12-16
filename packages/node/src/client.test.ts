import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vite-plus/test';
import { MAX_QUEUE, NodeClient } from './client.ts';
import { flush, getClient, init, wrap } from './index.ts';
import { onRequestError, register, withApp } from './next.ts';
import { traceFromHeaders } from './trace.ts';
import type { NodeOptions } from './types.ts';

const TRACE = '4bf92f3577b34da6a3ce929d0e0e4736';
const PARENT = `00-${TRACE}-00f067aa0ba902b7-01`;

interface Sent {
  url: string;
  headers: Record<string, string>;
  body: {
    batch_id: string;
    sdk: { name: string };
    environment?: string;
    events: Record<string, unknown>[];
  };
}

function fakeFetch(status = 202) {
  const sent: Sent[] = [];
  const fn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({
      url: String(url),
      headers: init?.headers as Record<string, string>,
      body: JSON.parse(String(init?.body)),
    });
    return new Response(null, { status });
  });
  return { fn: fn as unknown as typeof fetch, sent };
}

const client = (o: Partial<NodeOptions> = {}) =>
  new NodeClient({ host: 'https://a.test/', secretKey: 'sk_test_123456', ...o });

describe('traceFromHeaders', () => {
  it('reads the W3C traceparent the browser SDK sends', () => {
    expect(traceFromHeaders(new Headers({ traceparent: PARENT, 'x-request-id': 'r1' }))).toEqual({
      traceId: TRACE,
      parentId: '00f067aa0ba902b7',
      requestId: 'r1',
    });
    expect(traceFromHeaders({ traceparent: PARENT }).traceId).toBe(TRACE);
  });

  it('makes up a trace id for a missing or invalid header', () => {
    for (const h of [
      {},
      { traceparent: 'garbage' },
      { traceparent: `00-${'0'.repeat(32)}-00f067aa0ba902b7-01` },
    ]) {
      const t = traceFromHeaders(h);
      expect(t.traceId).toMatch(/^[\da-f]{32}$/);
      expect(t.traceId).not.toBe('0'.repeat(32));
    }
  });
});

describe('NodeClient', () => {
  it('posts one batch with the bearer key, the environment and every event', async () => {
    const f = fakeFetch();
    const c = client({ fetch: f.fn, environment: 'production' });
    c.captureException(new TypeError('x is undefined'), { traceId: TRACE, route: '/api/pay' });
    c.log('warn', 'slow db', { ms: 900 });
    c.recordRequest({ method: 'post', status: 502, durationMs: 40 }, { traceId: TRACE });
    expect(await c.flush()).toBe(true);
    expect(f.sent).toHaveLength(1);
    const s = f.sent[0]!;
    expect(s.url).toBe('https://a.test/v1/server');
    expect(s.headers.authorization).toBe('Bearer sk_test_123456');
    expect(s.body.sdk.name).toBe('@app/node');
    expect(s.body.environment).toBe('production');
    expect(s.body.events.map((e) => e.type)).toEqual(['error', 'log', 'request']);
    expect(s.body.events[0]).toMatchObject({
      name: 'TypeError',
      message: 'x is undefined',
      trace_id: TRACE,
      route: '/api/pay',
    });
    expect(s.body.events[2]).toMatchObject({ method: 'POST', status: 502, duration_ms: 40 });
    expect(c.pending).toBe(0);
  });

  it('never sends a trace id the server would reject', async () => {
    const f = fakeFetch();
    const c = client({ fetch: f.fn });
    c.log('info', 'x', {}, { traceId: 'not-a-trace' });
    await c.flush();
    expect(f.sent[0]!.body.events[0]).not.toHaveProperty('trace_id');
  });

  it('does nothing when there is nothing to send', async () => {
    const f = fakeFetch();
    expect(await client({ fetch: f.fn }).flush()).toBe(true);
    expect(f.sent).toHaveLength(0);
  });

  it('resolves false and never rejects when the server fails or is unreachable', async () => {
    const onError = vi.fn();
    const down = client({
      fetch: (() => Promise.reject(new Error('ECONNREFUSED'))) as typeof fetch,
      onError,
    });
    down.log('error', 'x');
    expect(await down.flush()).toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);

    const f = fakeFetch(500);
    const refused = client({ fetch: f.fn });
    refused.log('error', 'x');
    expect(await refused.flush()).toBe(false);
  });

  it('gives up after the flush timeout on a hanging endpoint', async () => {
    const hanging = ((_: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      })) as typeof fetch;
    const c = client({ fetch: hanging });
    c.log('info', 'x');
    const started = Date.now();
    expect(await c.flush(50)).toBe(false);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('keeps at most MAX_QUEUE events, dropping the oldest', async () => {
    const f = fakeFetch();
    const c = client({ fetch: f.fn });
    for (let i = 0; i < MAX_QUEUE + 5; i++) c.log('info', `m${i}`);
    expect(c.pending).toBe(MAX_QUEUE);
    await c.flush();
    expect(f.sent[0]!.body.events[0]).toMatchObject({ message: 'm5' });
  });

  it('samples only successful requests; failures, errors and logs always go', async () => {
    const f = fakeFetch();
    const c = client({ fetch: f.fn, sampleRate: 0 });
    c.recordRequest({ method: 'GET', status: 200, durationMs: 1 });
    c.recordRequest({ method: 'GET', status: 503, durationMs: 1 });
    c.captureException(new Error('e'));
    await c.flush();
    expect(f.sent[0]!.body.events.map((e) => e.type)).toEqual(['request', 'error']);
  });

  it('drops logs under minLogLevel and everything when disabled', async () => {
    const f = fakeFetch();
    const c = client({ fetch: f.fn, minLogLevel: 'warn' });
    c.log('info', 'no');
    c.log('error', 'yes');
    await c.flush();
    expect(f.sent[0]!.body.events).toHaveLength(1);

    const off = client({ fetch: f.fn, enabled: false });
    off.captureException(new Error('x'));
    expect(off.pending).toBe(0);
  });

  it('turns thrown non-errors into readable messages', async () => {
    const f = fakeFetch();
    const c = client({ fetch: f.fn });
    c.captureException({ code: 42 });
    c.captureException('plain');
    await c.flush();
    expect(f.sent[0]!.body.events.map((e) => e.message)).toEqual(['{"code":42}', 'plain']);
  });
});

describe('wrap', () => {
  it('records the request with the incoming trace and sends before returning', async () => {
    const f = fakeFetch();
    const c = client({ fetch: f.fn });
    const handler = c.wrap(async () => new Response('ok', { status: 201 }));
    const res = await handler(
      new Request('https://shop.test/api/orders/42?x=1', {
        method: 'POST',
        headers: { traceparent: PARENT },
      }),
    );
    expect(res.status).toBe(201);
    expect(f.sent[0]!.body.events[0]).toMatchObject({
      type: 'request',
      method: 'POST',
      status: 201,
      trace_id: TRACE,
      route: '/api/orders/42',
    });
  });

  it('captures a thrown error, records a 500 and rethrows the same error', async () => {
    const f = fakeFetch();
    const c = client({ fetch: f.fn });
    const boom = new RangeError('bad');
    const handler = c.wrap(async () => {
      throw boom;
    });
    await expect(handler(new Request('https://shop.test/api/x'))).rejects.toBe(boom);
    expect(f.sent[0]!.body.events.map((e) => [e.type, e.status ?? e.name])).toEqual([
      ['error', 'RangeError'],
      ['request', 500],
    ]);
  });

  it('hands the send to waitUntil from a Workers-style context argument', async () => {
    const f = fakeFetch();
    const c = client({ fetch: f.fn });
    const pending: Promise<unknown>[] = [];
    const handler = c.wrap(
      async (_req: Request, _env: unknown, _ctx: unknown) => new Response('ok'),
    );
    await handler(
      new Request('https://shop.test/'),
      {},
      { waitUntil: (p: Promise<unknown>) => pending.push(p) },
    );
    expect(pending).toHaveLength(1);
    await Promise.all(pending);
    expect(f.sent).toHaveLength(1);
  });
});

describe('global API and Next.js glue', () => {
  it('runs handlers unwrapped and flushes nothing before init', async () => {
    expect(getClient()).toBeUndefined();
    const res = await wrap(async () => new Response('ok'))(new Request('https://shop.test/'));
    expect(res.status).toBe(200);
    expect(await flush()).toBe(true);
  });

  it('onRequestError reports the error with its trace and waits for the send', async () => {
    const f = fakeFetch();
    init({ host: 'https://a.test', secretKey: 'sk_test_123456', fetch: f.fn });
    register({ host: 'https://ignored.test', secretKey: 'sk_other_123456' });
    await onRequestError(
      Object.assign(new Error('render failed'), { digest: '123' }),
      { path: '/blog/hello?x=1', method: 'GET', headers: { traceparent: PARENT } },
      { routerKind: 'App Router', routePath: '/app/blog/[slug]', routeType: 'render' },
    );
    expect(f.sent).toHaveLength(1);
    expect(f.sent[0]!.url).toBe('https://a.test/v1/server');
    expect(f.sent[0]!.body.events[0]).toMatchObject({
      type: 'error',
      message: 'render failed',
      trace_id: TRACE,
      route: '/blog/hello',
    });
  });

  it('withApp hands the send to Next after()', async () => {
    const f = fakeFetch();
    init({ host: 'https://a.test', secretKey: 'sk_test_123456', fetch: f.fn });
    const tasks: (() => Promise<unknown>)[] = [];
    const handler = withApp(async () => new Response('ok'), { after: (t) => tasks.push(t) });
    await handler(new Request('https://shop.test/api/x'));
    expect(tasks).toHaveLength(1);
    await tasks[0]!();
    expect(f.sent).toHaveLength(1);
  });
});

describe('host normalisation', () => {
  it('strips trailing slashes from the host, however many', async () => {
    for (const host of [
      'https://a.test/',
      'https://a.test///',
      `https://a.test${'/'.repeat(100_000)}`,
    ]) {
      const { fn, sent } = fakeFetch();
      const c = client({ host, fetch: fn });
      c.log('info', 'hi');
      await c.flush();
      expect(sent[0]?.url).toBe('https://a.test/v1/server');
    }
  });
});

describe('portability', () => {
  it('uses no Node-only modules, so it runs on edge runtimes and Workers', () => {
    const dir = import.meta.dirname;
    for (const file of readdirSync(dir).filter(
      (f) => f.endsWith('.ts') && !f.endsWith('.test.ts'),
    )) {
      // Code only: the usage examples in doc comments mention process.env on purpose.
      const text = readFileSync(join(dir, file), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      expect(text, file).not.toMatch(/from ['"]node:|require\(|\bprocess\.|\bBuffer\b/);
    }
  });
});
