import { afterEach, describe, expect, it } from 'vite-plus/test';
import type { CreatedProject, IntegrationsStatus } from '@app/shared';
import { ingest, ingestServer, json, makeHarness, type Harness } from '../../testing/harness.ts';

const TOKEN = 'scrape-token-0123456789';

let h: Harness;
afterEach(async () => {
  await h?.close();
});

const scrape = (token?: string) =>
  Promise.resolve(
    h.app.request(
      '/metrics',
      token === undefined ? {} : { headers: { authorization: `Bearer ${token}` } },
    ),
  );

async function setup(env: Record<string, string> = {}) {
  h = makeHarness({ env: { METRICS_TOKEN: TOKEN, ...env } });
  await h.login();
  return json<CreatedProject>(await h.post('/api/projects', { name: 'Shop' }));
}

describe('/metrics', () => {
  it('is off (404) until METRICS_TOKEN is set', async () => {
    h = makeHarness();
    expect((await scrape()).status).toBe(404);
    expect((await scrape('anything-at-all-123')).status).toBe(404);
  });

  it('needs the bearer token, not the dashboard cookie', async () => {
    await setup();
    const none = await scrape();
    expect(none.status).toBe(401);
    expect(none.headers.get('www-authenticate')).toBe('Bearer realm="metrics"');
    expect((await scrape('wrong-token-0123456789')).status).toBe(401);
    expect((await scrape(`${TOKEN}x`)).status).toBe(401);
    expect((await h.get('/metrics')).status).toBe(401);
    expect((await scrape(TOKEN)).status).toBe(200);
  });

  it('slows down a token guesser', async () => {
    await setup();
    const statuses = [];
    for (let i = 0; i < 31; i++) statuses.push((await scrape(`guess-${i}-0123456789`)).status);
    expect(statuses.slice(0, 30).every((s) => s === 401)).toBe(true);
    expect(statuses[30]).toBe(429);
  });

  it('exposes product, HTTP, storage and process figures in the Prometheus format', async () => {
    const project = await setup();
    const now = Date.now();
    await ingest(h, project.publicKey, {
      events: [
        { ts: now - 5000, path: '/cart' },
        { ts: now - 4000, path: '/pay' },
        { type: 'rage_click', ts: now - 3000 },
        {
          type: 'request',
          ts: now - 2000,
          props: { method: 'POST', target: '/api/pay', status: 500, duration_ms: 9 },
        },
        {
          type: 'request',
          ts: now - 1900,
          props: { method: 'GET', target: '/api/ok', status: 200, duration_ms: 2 },
        },
        { type: 'log', ts: now - 1500, props: { level: 'error', message: 'oops' } },
        { type: 'error', ts: now - 1000, props: { name: 'Error', message: 'boom' } },
      ],
    });
    await ingestServer(h, project.secretKey, [
      { type: 'request', method: 'GET', route: '/api/orders', status: 503, duration_ms: 3 },
      { type: 'log', level: 'info', message: 'started' },
      { type: 'error', name: 'DbError', message: 'timeout' },
    ]);

    const res = await scrape(TOKEN);
    expect(res.headers.get('content-type')).toBe('text/plain; version=0.0.4; charset=utf-8');
    const text = await res.text();
    const p = `project="${project.id}"`;
    for (const line of [
      `app_sessions_total{${p}} 1`,
      `app_pageviews_total{${p}} 2`,
      `app_frustration_clicks_total{${p},kind="rage"} 1`,
      `app_failed_requests_total{${p},source="browser"} 1`,
      `app_failed_requests_total{${p},source="server"} 1`,
      `app_errors_total{${p},source="browser"} 1`,
      `app_errors_total{${p},source="server"} 1`,
      `app_logs_total{${p},source="browser",level="error"} 1`,
      `app_logs_total{${p},source="server",level="info"} 1`,
      `app_ingest_events_total{${p},type="pageview"} 2`,
      `app_ingest_batches_total{endpoint="browser",result="stored"} 1`,
      `app_ingest_batches_total{endpoint="server",result="stored"} 1`,
      `app_http_requests_total{route="/v1/e",method="POST",status="202"} 1`,
      'app_projects 1',
    ]) {
      expect(text).toContain(`${line}\n`);
    }
    expect(text).toMatch(
      /app_http_request_duration_seconds_bucket\{route="\/v1\/e",method="POST",le="\+Inf"\} 1/,
    );
    expect(text).toMatch(/app_db_size_bytes [1-9]\d*/);
    expect(text).toMatch(/process_resident_memory_bytes [1-9]\d*/);
    expect(text).toMatch(/nodejs_eventloop_lag_p99_seconds /);
    // Route patterns, never raw ids: no session or project id in an HTTP label.
    expect(text).toContain('route="/api/projects"');
    expect(text).not.toMatch(
      /app_http_requests_total\{route="[^"]*(?:session-default|anon-default)/,
    );
  });

  it('counts a retried batch once', async () => {
    const project = await setup();
    const body = JSON.stringify({
      batch_id: 'batch-retry-1',
      sent_at: Date.now(),
      sdk: { name: 'test', version: '0' },
      session_id: 'session-retry',
      anon_id: 'anon-retry',
      user_id: null,
      events: [
        {
          id: 'evt-retry-1',
          type: 'pageview',
          ts: Date.now(),
          url: 'https://shop.test/',
          props: {},
        },
      ],
    });
    const send = () =>
      h.app.request('/v1/e', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-project-key': project.publicKey,
          'user-agent':
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36',
        },
        body,
      });
    const first = await send();
    expect(first.status, await first.text()).toBe(202);
    await send();
    const text = await (await scrape(TOKEN)).text();
    expect(text).toContain(`app_pageviews_total{project="${project.id}"} 1\n`);
    expect(text).toContain(`app_sessions_total{project="${project.id}"} 1\n`);
    expect(text).toContain('app_ingest_batches_total{endpoint="browser",result="duplicate"} 1\n');
  });
});

describe('/api/integrations/status', () => {
  it('needs the dashboard login and reports every integration without secrets', async () => {
    await setup({
      OTEL_EXPORTER_OTLP_ENDPOINT: 'https://otlp.example.com/otlp',
      OTEL_EXPORTER_OTLP_HEADERS: 'Authorization=Basic%20c2VjcmV0',
    });
    expect((await h.get('/api/integrations/status', { auth: false })).status).toBe(401);

    const status = await json<IntegrationsStatus>(await h.get('/api/integrations/status'));
    expect(status).toMatchObject({
      serviceName: 'replay',
      publicUrl: 'https://analytics.example.com',
      metrics: { enabled: true, url: 'https://analytics.example.com/metrics' },
      otlp: { enabled: true, endpoint: 'https://otlp.example.com', signals: ['logs', 'metrics'] },
      mcp: { enabled: true, url: 'https://analytics.example.com/mcp' },
      logs: { format: 'json', destination: 'stdout' },
    });
    const raw = JSON.stringify(status);
    expect(raw).not.toContain(TOKEN);
    expect(raw).not.toContain('c2VjcmV0');
    expect(raw).not.toContain('.com/otlp');
  });
});

describe('MCP_ENABLED=false', () => {
  it('turns off /mcp, OAuth discovery and token management', async () => {
    await setup({ MCP_ENABLED: 'false' });
    const mcp = await h.app.request('/mcp', {
      method: 'POST',
      headers: { authorization: 'Bearer x', 'content-type': 'application/json' },
      body: '{}',
    });
    expect(mcp.status).toBe(404);
    expect((await h.app.request('/.well-known/oauth-authorization-server')).status).toBe(404);
    expect((await h.app.request('/.well-known/oauth-protected-resource/mcp')).status).toBe(404);
    expect((await h.app.request('/oauth/register', { method: 'POST', body: '{}' })).status).toBe(
      404,
    );
    expect((await h.get('/api/ai/tokens')).status).toBe(404);

    const status = await json<IntegrationsStatus>(await h.get('/api/integrations/status'));
    expect(status.mcp.enabled).toBe(false);
  });
});
