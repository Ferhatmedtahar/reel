import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import type { CreatedProject, IntegrationsStatus } from '@app/shared';
import { ingest, ingestServer, json, makeHarness, type Harness } from '../testing/harness.ts';
import { Counter, Gauge, Histogram } from './metrics.ts';
import { encodeMetrics, OtlpExporter, parseHeaders } from './otlp.ts';

const TRACE = '0af7651916cd43dd8448eb211c80319c';

describe('parseHeaders', () => {
  it('reads OTEL_EXPORTER_OTLP_HEADERS, URL-decoding values and skipping junk', () => {
    expect(
      parseHeaders('Authorization=Basic%20YWJj, X-Scope-OrgID = tenant-1 ,junk,=nokey,a=b=c'),
    ).toEqual({
      Authorization: 'Basic YWJj',
      'X-Scope-OrgID': 'tenant-1',
      a: 'b=c',
    });
    expect(parseHeaders(undefined)).toEqual({});
    expect(parseHeaders('k=%E0%A4%A')).toEqual({ k: '%E0%A4%A' });
  });
});

describe('encodeMetrics', () => {
  it('sends counters as cumulative monotonic sums and histogram buckets per interval', () => {
    const c = new Counter('c_total', 'a counter');
    c.inc({ project: 'p' }, 3);
    const g = new Gauge('g', 'a gauge');
    g.set(1.5);
    const h = new Histogram('h_seconds', 'a histogram', [0.1, 1]);
    h.observe(0.05);
    h.observe(0.5);
    h.observe(3);
    const empty = new Counter('never_total', 'never touched');

    const out = encodeMetrics([c, g, h, empty], 2000, 1000) as Record<string, any>[];
    expect(out.map((m) => m.name)).toEqual(['c_total', 'g', 'h_seconds']);
    expect(out[0]!.sum).toMatchObject({ aggregationTemporality: 2, isMonotonic: true });
    expect(out[0]!.sum.dataPoints[0]).toMatchObject({
      asDouble: 3,
      startTimeUnixNano: '1000000000',
      timeUnixNano: '2000000000',
      attributes: [{ key: 'project', value: { stringValue: 'p' } }],
    });
    expect(out[1]!.gauge.dataPoints[0].asDouble).toBe(1.5);
    expect(out[2]!.histogram.dataPoints[0]).toMatchObject({
      count: '3',
      explicitBounds: [0.1, 1],
      bucketCounts: ['1', '1', '1'],
    });
  });
});

describe('OTLP exporter', () => {
  let h: Harness;
  afterEach(async () => {
    await h?.close();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const collector = (status = 200) => {
    const calls: { url: string; headers: Record<string, string>; body: any }[] = [];
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({
        url,
        headers: init.headers as Record<string, string>,
        body: JSON.parse(String(init.body)),
      });
      return new Response(null, { status });
    });
    vi.stubGlobal('fetch', fetch);
    return { calls, fetch };
  };

  async function setup(env: Record<string, string> = {}) {
    h = makeHarness({
      env: {
        OTEL_EXPORTER_OTLP_ENDPOINT: 'https://user:pass@otlp.example.com/otlp/',
        OTEL_EXPORTER_OTLP_HEADERS: 'Authorization=Basic%20abc',
        OTEL_SERVICE_NAME: 'replay-test',
        ...env,
      },
    });
    await h.login();
    return json<CreatedProject>(await h.post('/api/projects', { name: 'Shop' }));
  }

  it('pushes failed requests, logs and errors as OTLP log records, without user ids by default', async () => {
    const project = await setup();
    const { calls } = collector();
    const now = Date.now();
    await ingest(h, project.publicKey, {
      user: 'user-42',
      events: [
        { ts: now - 3000, path: '/cart' },
        {
          type: 'request',
          ts: now - 2000,
          props: {
            method: 'post',
            target: '/api/pay',
            status: 502,
            duration_ms: 30,
            trace_id: TRACE,
          },
        },
        {
          type: 'request',
          ts: now - 1900,
          props: { method: 'get', target: '/api/ok', status: 200, duration_ms: 5 },
        },
        { type: 'log', ts: now - 1500, props: { level: 'warn', message: 'card a@b.com declined' } },
        { type: 'error', ts: now - 1000, props: { name: 'TypeError', message: 'x is undefined' } },
      ],
    });
    await ingestServer(h, project.secretKey, [
      { type: 'log', level: 'error', message: 'db timeout', trace_id: TRACE },
      { type: 'request', method: 'GET', route: '/api/orders', status: 404, duration_ms: 3 },
    ]);
    await h.container.inject(OtlpExporter).flushLogs();

    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call!.url).toBe('https://user:pass@otlp.example.com/otlp/v1/logs');
    expect(call!.headers).toMatchObject({
      Authorization: 'Basic abc',
      'content-type': 'application/json',
    });
    const { resource, scopeLogs } = call!.body.resourceLogs[0];
    expect(resource.attributes).toContainEqual({
      key: 'service.name',
      value: { stringValue: 'replay-test' },
    });

    const records = scopeLogs[0].logRecords as Record<string, any>[];
    const attr = (r: Record<string, any>, key: string) =>
      r.attributes.find((a: { key: string }) => a.key === key)?.value;
    const kinds = records.map((r) => `${attr(r, 'app.kind').stringValue}:${r.body.stringValue}`);
    expect(kinds).toEqual([
      'failed_request:POST /api/pay 502',
      'log:card [email] declined',
      'error:TypeError: x is undefined',
      'failed_request:GET /api/orders 404',
      'log:db timeout',
    ]);
    expect(records[0]).toMatchObject({ severityText: 'ERROR', severityNumber: 17, traceId: TRACE });
    expect(records[1]).toMatchObject({ severityText: 'WARN' });
    expect(records[3]).toMatchObject({ severityText: 'WARN' });
    expect(attr(records[0]!, 'http.response.status_code')).toEqual({ intValue: '502' });
    expect(attr(records[0]!, 'app.session_id')?.stringValue).toContain(project.id);
    expect(records.some((r) => attr(r, 'enduser.id'))).toBe(false);
    expect(JSON.stringify(call!.body)).not.toContain('user-42');
  });

  it('adds the user id only when OTLP_INCLUDE_USER_ID is on', async () => {
    const project = await setup({ OTLP_INCLUDE_USER_ID: 'true' });
    const { calls } = collector();
    await ingest(h, project.publicKey, {
      user: 'user-42',
      events: [{ type: 'error', ts: Date.now(), props: { name: 'Error', message: 'boom' } }],
    });
    await h.container.inject(OtlpExporter).flushLogs();
    const record = calls[0]!.body.resourceLogs[0].scopeLogs[0].logRecords[0];
    expect(record.attributes).toContainEqual({
      key: 'enduser.id',
      value: { stringValue: 'user-42' },
    });
  });

  it('keeps a failed batch for a later retry and never reports the credentials', async () => {
    const project = await setup();
    const failing = collector(503);
    await ingestServer(h, project.secretKey, [{ type: 'log', level: 'info', message: 'one' }]);
    const exporter = h.container.inject(OtlpExporter);
    await exporter.flushLogs();
    expect(failing.calls).toHaveLength(1);
    expect(exporter.status()).toMatchObject({
      queued: 1,
      sent: 0,
      lastError: 'collector answered 503',
    });

    // Too early: the retry waits.
    await exporter.flushLogs();
    expect(failing.calls).toHaveLength(1);

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 11_000);
    const ok = collector(200);
    await exporter.flushLogs();
    expect(ok.calls).toHaveLength(1);
    expect(exporter.status()).toMatchObject({ queued: 0, sent: 1 });

    const status = await json<IntegrationsStatus>(await h.get('/api/integrations/status'));
    expect(status.otlp.endpoint).toBe('https://otlp.example.com');
    expect(JSON.stringify(status)).not.toMatch(/pass|abc/);
  });

  it('drops the oldest records when the queue is full, and counts them', async () => {
    await setup();
    collector();
    const exporter = h.container.inject(OtlpExporter);
    for (let i = 0; i < 5003; i++)
      exporter.log({ ts: i, severity: 'info', body: `n${i}`, attrs: {} });
    expect(exporter.status()).toMatchObject({ queued: 5000, dropped: 3 });
    const metrics = await h.app.request('/metrics');
    expect(metrics.status).toBe(404);
  });

  it('pushes metrics when that signal is on, and nothing at all without an endpoint', async () => {
    await setup({ OTLP_SIGNALS: 'metrics' });
    const { calls } = collector();
    const exporter = h.container.inject(OtlpExporter);
    exporter.log({ ts: 1, severity: 'info', body: 'ignored: logs are off', attrs: {} });
    await exporter.flushLogs();
    await exporter.flushMetrics();
    expect(calls.map((c) => c.url)).toEqual(['https://user:pass@otlp.example.com/otlp/v1/metrics']);
    const names = calls[0]!.body.resourceMetrics[0].scopeMetrics[0].metrics.map(
      (m: { name: string }) => m.name,
    );
    expect(names).toContain('process_resident_memory_bytes');
    expect(names).toContain('app_http_requests_total');
    await h.close();

    h = makeHarness();
    const off = collector();
    const idle = h.container.inject(OtlpExporter);
    idle.log({ ts: 1, severity: 'info', body: 'x', attrs: {} });
    await idle.flushLogs();
    await idle.flushMetrics();
    expect(off.calls).toHaveLength(0);
    expect(idle.status()).toMatchObject({ enabled: false, endpoint: null });
  });
});
