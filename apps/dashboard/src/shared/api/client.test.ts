import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { api, ApiRequestError } from './client.ts';

const stub = (impl: typeof fetch) => vi.stubGlobal('fetch', vi.fn(impl));
afterEach(() => vi.unstubAllGlobals());

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('api()', () => {
  it('sends the CSRF header and same-origin credentials, and JSON-encodes the body', async () => {
    const spy = vi.fn(async () => jsonResponse({ ok: 1 }));
    vi.stubGlobal('fetch', spy);
    await api('POST', '/api/projects', { name: 'x' });
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/projects');
    expect(init.credentials).toBe('same-origin');
    expect(init.headers).toMatchObject({
      'x-requested-with': 'fetch',
      'content-type': 'application/json',
    });
    expect(init.body).toBe('{"name":"x"}');
  });

  it('does not send a content-type on a bodyless GET', async () => {
    const spy = vi.fn(async () => jsonResponse([]));
    vi.stubGlobal('fetch', spy);
    await api('GET', '/api/projects');
    const init = (spy.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.headers).not.toHaveProperty('content-type');
  });

  it('returns parsed JSON, and undefined for 204', async () => {
    stub(async () => jsonResponse({ a: 1 }));
    expect(await api('GET', '/x')).toEqual({ a: 1 });
    stub(async () => new Response(null, { status: 204 }));
    expect(await api('DELETE', '/x')).toBeUndefined();
  });

  it('turns the API error envelope into an ApiRequestError', async () => {
    stub(async () =>
      jsonResponse({ error: { code: 'rate_limited', message: 'Too many requests' } }, 429),
    );
    const err = await api('POST', '/x', {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    expect(err).toMatchObject({ status: 429, code: 'rate_limited', message: 'Too many requests' });
  });

  it('survives a non-JSON error body (a proxy HTML page)', async () => {
    stub(
      async () =>
        new Response('<html>Bad gateway</html>', { status: 502, statusText: 'Bad Gateway' }),
    );
    const err = await api('GET', '/x').catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 502, code: 'internal', message: 'Bad Gateway' });
  });

  it('maps a network failure to code "network" with a readable message', async () => {
    stub(async () => {
      throw new TypeError('fetch failed');
    });
    const err = await api('GET', '/x').catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 0, code: 'network' });
    expect((err as Error).message).toMatch(/could not reach the server/i);
  });

  it('lets an abort through unchanged so callers can ignore it', async () => {
    stub(async () => {
      throw new DOMException('aborted', 'AbortError');
    });
    const err = await api('GET', '/x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DOMException);
  });
});
