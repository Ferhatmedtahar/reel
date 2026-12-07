import { afterEach, describe, expect, it } from 'vite-plus/test';
import { makeHarness, type Harness } from '../../testing/harness.ts';

let h: Harness;
afterEach(() => h.close());

// The only API route a stranger may call.
const PUBLIC = new Set(['POST /api/auth/login']);

describe('route protection', () => {
  it('every /api route answers 401 without a session (new routes are covered automatically)', async () => {
    h = makeHarness();
    const routes = h.app.routes.filter(
      (r) =>
        r.path.startsWith('/api/') && r.method !== 'ALL' && !PUBLIC.has(`${r.method} ${r.path}`),
    );
    expect(routes.length).toBeGreaterThan(15);

    const unprotected: string[] = [];
    for (const r of routes) {
      const path = r.path.replace(/:[A-Za-z]+/g, 'x');
      const res = await h.call(r.method, path, {
        auth: false,
        body: r.method === 'GET' || r.method === 'DELETE' ? undefined : {},
      });
      if (res.status !== 401) unprotected.push(`${r.method} ${r.path} -> ${res.status}`);
    }
    expect(unprotected).toEqual([]);
  });

  it('/health stays public', async () => {
    h = makeHarness();
    expect((await h.get('/health', { auth: false })).status).toBe(200);
  });
});
