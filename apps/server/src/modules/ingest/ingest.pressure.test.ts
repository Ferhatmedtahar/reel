import type { CreatedProject } from '@app/shared';
import { count } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { override } from '../../core/index.ts';
import { events, requests } from '../../database/schema.ts';
import { ingest, ingestServer, json, makeHarness, type Harness } from '../../testing/harness.ts';
import { IngestModule } from './ingest.module.ts';
import { IngestPressureProvider, SHED_RETRY_AFTER_SECONDS } from './ingest.pressure.ts';

describe('ingest load shedding', () => {
  let h: Harness;
  afterEach(async () => {
    await h.close();
  });

  const setup = async (overloaded: { value: boolean }) => {
    h = makeHarness({
      overrides: [override(IngestPressureProvider, { overloaded: () => overloaded.value })],
    });
    await h.login();
    return json<CreatedProject>(await h.post('/api/projects', { name: 'Shop' }));
  };

  it('answers 429 with Retry-After on both ingest routes while overloaded, and stores nothing', async () => {
    const state = { value: true };
    const project = await setup(state);
    const browser = await ingest(h, project.publicKey, { events: [{ ts: Date.now() }] });
    expect(browser.status).toBe(429);
    expect(browser.headers.get('retry-after')).toBe(String(SHED_RETRY_AFTER_SECONDS));
    const server = await ingestServer(h, project.secretKey, [
      { type: 'request', method: 'GET', route: '/a', status: 200, duration_ms: 1 },
    ]);
    expect(server.status).toBe(429);
    const { db } = h.db();
    expect(db.select({ n: count() }).from(events).get()?.n).toBe(0);
    expect(db.select({ n: count() }).from(requests).get()?.n).toBe(0);

    // Load drops: the same batches go through, which is what the SDKs do after Retry-After.
    state.value = false;
    expect((await ingest(h, project.publicKey, { events: [{ ts: Date.now() }] })).status).toBe(202);
    expect(db.select({ n: count() }).from(events).get()?.n).toBe(1);
  });

  it('never sheds the dashboard', async () => {
    await setup({ value: true });
    expect((await h.get('/api/projects')).status).toBe(200);
  });

  it('INGEST_SHED_LAG_MS=0 turns shedding off', () => {
    h = makeHarness({ env: { INGEST_SHED_LAG_MS: '0' } });
    expect(h.container.injectFor(IngestModule)(IngestPressureProvider).overloaded()).toBe(false);
  });

  it('turns on when the event loop is blocked and off again when it recovers', async () => {
    h = makeHarness({ env: { INGEST_SHED_LAG_MS: '50' } });
    const pressure = h.container.injectFor(IngestModule)(IngestPressureProvider);
    expect(pressure.overloaded()).toBe(false);
    // Let the monitor take its first samples; in a real server it has been running long before any overload.
    await new Promise((r) => setTimeout(r, 300));
    const until = Date.now() + 1300;
    while (Date.now() < until) {
      // Busy: stands in for synchronous writes the server cannot keep up with.
    }
    await new Promise((r) => setTimeout(r, 1100));
    expect(pressure.overloaded()).toBe(true);
    await new Promise((r) => setTimeout(r, 2000));
    expect(pressure.overloaded()).toBe(true); // holds; one quiet second does not flip it back
    await new Promise((r) => setTimeout(r, SHED_RETRY_AFTER_SECONDS * 1000));
    expect(pressure.overloaded()).toBe(false);
  }, 15_000);
});
