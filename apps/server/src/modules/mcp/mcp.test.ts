import { afterEach, describe, expect, it } from 'vite-plus/test';
import type { AuditEntry, CreatedProject, Page } from '@app/shared';
import { RateLimiter } from '../../common/rate-limiter.ts';
import { override } from '../../core/index.ts';
import { ingest, ingestServer, json, makeHarness, type Harness } from '../../testing/harness.ts';
import { click, el, input, meta, mutation, snapshot, txt } from '../replay/replay-fixture.ts';
import { ReplayService, TEXT_BUDGET_MS } from '../replay/replay.service.ts';
import { McpLimits } from './mcp.guard.ts';
import { rangeOf } from './mcp.tools.ts';

/** Posts one recording chunk the way the browser SDK does. */
function sendChunk(publicKey: string, session: string, seq: number, events: object[]) {
  return Promise.resolve(
    h.app.request('/v1/r', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-project-key': publicKey },
      body: JSON.stringify({
        batch_id: `rb-${session}-${seq}`,
        session_id: session,
        anon_id: 'anon-default',
        sent_at: Date.now(),
        seq,
        events,
      }),
    }),
  );
}

const TRACE = '0af7651916cd43dd8448eb211c80319c';

let h: Harness;
let shop: CreatedProject;
let blog: CreatedProject;
let token: string;

afterEach(async () => {
  await h?.close();
});

async function setup(options: Parameters<typeof makeHarness>[0] = {}) {
  h = makeHarness(options);
  await h.login();
  shop = await json<CreatedProject>(await h.post('/api/projects', { name: 'Shop' }));
  blog = await json<CreatedProject>(await h.post('/api/projects', { name: 'Blog' }));
  const created = await json<{ token: string }>(
    await h.post('/api/ai/tokens', { name: 'Agent', projectIds: [shop.id] }),
  );
  token = created.token;
}

let rpcId = 0;
async function rpc(method: string, params: Record<string, unknown> = {}, bearer = token) {
  const res = await h.app.request('/mcp', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${bearer}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'mcp-protocol-version': '2025-06-18',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params }),
  });
  // 2025-era requests are answered as a one-message SSE stream; read its data line.
  const text = await res.text();
  const data = text.startsWith('{')
    ? text
    : (text.split('\n').find((l) => l.startsWith('data: ')) ?? 'data: {}').slice(6);
  return { status: res.status, body: JSON.parse(data) as Record<string, any> };
}

async function call(name: string, args: Record<string, unknown> = {}) {
  const { body } = await rpc('tools/call', { name, arguments: args });
  const result = body.result as { isError?: boolean; content: { text: string }[] };
  const text = result.content[0]!.text;
  return { isError: result.isError ?? false, text, data: result.isError ? null : JSON.parse(text) };
}

const audit = async () => (await json<Page<AuditEntry>>(await h.get('/api/ai/audit'))).items;

describe('MCP endpoint', () => {
  it('initializes and lists read-only tools', async () => {
    await setup();
    const init = await rpc('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '0' },
    });
    expect(init.status).toBe(200);
    expect(init.body.result.serverInfo.name).toBe('replay');
    const { body } = await rpc('tools/list');
    const tools = body.result.tools as { name: string; annotations: { readOnlyHint: boolean } }[];
    expect(tools.map((t) => t.name).sort()).toEqual(
      [
        'find_users',
        'get_heatmap_summary',
        'get_issue',
        'get_overview',
        'get_page_text_at',
        'get_routes_report',
        'get_session',
        'get_session_story',
        'get_session_timeline',
        'get_trace',
        'get_user',
        'list_failed_requests',
        'list_issue_occurrences',
        'list_issues',
        'list_projects',
        'search_logs',
        'search_sessions',
      ].sort(),
    );
    expect(tools.every((t) => t.annotations.readOnlyHint)).toBe(true);
  });

  it('only shows and reads the projects the token was granted', async () => {
    await setup();
    expect((await call('list_projects')).data).toEqual([{ id: shop.id, name: 'Shop' }]);
    const denied = await call('list_issues', { projectId: blog.id });
    expect(denied.isError).toBe(true);
    expect(denied.text).toMatch(/no access/);
    const rows = await audit();
    expect(rows[0]).toMatchObject({
      tool: 'list_issues',
      projectId: blog.id,
      result: 'denied',
      actor: 'Agent',
    });
    expect(rows[1]).toMatchObject({ tool: 'list_projects', result: 'ok' });
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it('refuses a session or issue of another project, even by id', async () => {
    await setup();
    const now = Date.now();
    await ingest(h, blog.publicKey, {
      session: 'blog-sess-1',
      events: [{ type: 'error', ts: now, props: { name: 'Error', message: 'blog boom' } }],
    });
    const sessionId = `${blog.id}:blog-sess-1`;
    expect((await call('get_session_timeline', { sessionId })).isError).toBe(true);
    const issues = await json<Page<{ id: string }>>(
      await h.get(`/api/issues?projectId=${blog.id}&from=0&to=${now + 60_000}`),
    );
    const res = await call('get_issue', { issueId: issues.items[0]!.id });
    expect(res.text).toMatch(/no access/);
    expect((await audit())[0]).toMatchObject({ result: 'denied', projectId: blog.id });
  });

  it('answers the questions an agent asks: errors, failed requests, logs and the whole trace', async () => {
    await setup();
    const now = Date.now();
    await ingest(h, shop.publicKey, {
      session: 'checkout-1',
      events: [
        { type: 'pageview', ts: now - 3000, path: '/checkout' },
        {
          type: 'request',
          ts: now - 2000,
          props: { method: 'POST', target: '/api/pay', status: 502, trace_id: TRACE },
        },
        { type: 'log', ts: now - 1500, props: { level: 'error', message: 'payment failed' } },
      ],
    });
    await ingestServer(h, shop.secretKey, [
      {
        type: 'request',
        method: 'POST',
        route: '/api/pay',
        status: 502,
        duration_ms: 30,
        trace_id: TRACE,
        ts: now - 1900,
      },
      {
        type: 'error',
        name: 'GatewayError',
        message: 'stripe timeout',
        stack: 'GatewayError: stripe timeout\n    at pay (/srv/pay.js:3:1)',
        trace_id: TRACE,
        ts: now - 1950,
      },
      { type: 'log', level: 'warn', message: 'retry 1', trace_id: TRACE, ts: now - 1980 },
    ]);

    const issues = await call('list_issues', { projectId: shop.id });
    expect(issues.data.items[0]).toMatchObject({ title: 'GatewayError: stripe timeout' });
    expect(issues.data.items[0].url).toMatch(/^https:\/\/analytics\.example\.com\/errors\//);

    const failed = await call('list_failed_requests', { projectId: shop.id });
    expect(failed.data.items.map((r: { source: string }) => r.source).sort()).toEqual([
      'browser',
      'server',
    ]);

    const logs = await call('search_logs', { projectId: shop.id, text: 'retry' });
    expect(logs.data.items).toEqual([
      expect.objectContaining({
        source: 'server',
        level: 'warn',
        message: 'retry 1',
        traceId: TRACE,
      }),
    ]);
    const errorsOnly = await call('search_logs', { projectId: shop.id, minLevel: 'error' });
    expect(errorsOnly.data.items.map((l: { message: string }) => l.message)).toEqual([
      'payment failed',
    ]);

    const trace = await call('get_trace', { projectId: shop.id, traceId: TRACE });
    expect(trace.data.sessionId).toBe(`${shop.id}:checkout-1`);
    expect(trace.data.requests).toHaveLength(2);
    expect(trace.data.errors[0]).toMatchObject({ source: 'server', message: 'stripe timeout' });
    expect(trace.data.logs).toHaveLength(1);

    const timeline = await call('get_session_timeline', { sessionId: `${shop.id}:checkout-1` });
    expect(timeline.data.map((i: { kind: string }) => i.kind)).toEqual([
      'pageview',
      'request',
      'log',
      'server_error',
      'server_request',
      'log',
    ]);
    expect(timeline.data[1].url).toContain('?at=');

    const sessions = await call('search_sessions', { projectId: shop.id, hasErrors: false });
    expect(sessions.data.items[0].id).toBe(`${shop.id}:checkout-1`);
  });

  it('reads the recording as text: the story, and the page at a moment', async () => {
    await setup();
    const t0 = Date.now() - 120_000;
    await ingest(h, shop.publicKey, {
      session: 'recorded-1',
      events: [
        { ts: t0, path: '/checkout' },
        { type: 'error', ts: t0 + 2_200, props: { name: 'PaymentError', message: 'declined' } },
      ],
    });
    const alert = el(30, 'div', { role: 'alert' }, [txt(31, 'Payment failed')]);
    expect(
      (
        await sendChunk(shop.publicKey, 'recorded-1', 0, [
          meta(t0),
          snapshot(t0 + 10),
          input(t0 + 1_000, 13),
          click(t0 + 2_000, 16),
          mutation(t0 + 2_500, { adds: [{ parentId: 24, nextId: null, node: alert }] }),
        ])
      ).status,
    ).toBe(202);
    // A minute later the SDK takes a new full snapshot: now the receipt page.
    const receipt = {
      type: 0,
      id: 1,
      childNodes: [
        el(2, 'html', {}, [el(8, 'body', {}, [el(9, 'h1', {}, [txt(10, 'Thank you')])])]),
      ],
    };
    await sendChunk(shop.publicKey, 'recorded-1', 1, [
      meta(t0 + 60_000, 'https://shop.test/receipt'),
      snapshot(t0 + 60_010, receipt),
    ]);
    const sessionId = `${shop.id}:recorded-1`;

    const story = await call('get_session_story', { sessionId });
    expect(story.isError).toBe(false);
    expect(story.data.recorded).toBe(true);
    const lines = story.data.lines as { offset: string; kind: string; text: string; url: string }[];
    expect(lines.map((l) => [l.offset, l.kind])).toEqual(
      expect.arrayContaining([
        ['0:00', 'page'],
        ['0:01', 'input'],
        ['0:02', 'click'],
        ['0:02', 'error'],
        ['0:02', 'alert'],
      ]),
    );
    // The second chunk's page, about a minute in (skew can differ by a millisecond between chunks).
    expect(lines.at(-1)).toMatchObject({
      kind: 'page',
      offset: expect.stringMatching(/^(0:59|1:00)$/),
    });
    expect(lines.at(-1)!.text).toContain('/receipt');
    expect(lines.find((l) => l.kind === 'click')!.text).toBe("Clicked button 'Buy now'");
    expect(lines[0]!.url).toContain(`/sessions/${encodeURIComponent(sessionId)}?at=`);
    expect(story.text).not.toContain('hunter2');

    const before = await call('get_page_text_at', { sessionId, offsetSeconds: 3 });
    expect(before.data).toMatchObject({ headings: ['Checkout'], alerts: ['Payment failed'] });
    const after = await call('get_page_text_at', {
      sessionId,
      at: new Date(t0 + 61_000).toISOString(),
    });
    expect(after.data).toMatchObject({ url: 'https://shop.test/receipt', headings: ['Thank you'] });
    expect(after.text).not.toContain('hunter2');

    // Without a recording: the story falls back to events, the page tool says why it cannot answer.
    await ingest(h, shop.publicKey, { session: 'plain-visit-1', events: [{ ts: t0, path: '/' }] });
    const plain = await call('get_session_story', { sessionId: `${shop.id}:plain-visit-1` });
    expect(plain.data.recorded).toBe(false);
    expect(plain.data.notes.join(' ')).toMatch(/no recording/);
    const none = await call('get_page_text_at', {
      sessionId: `${shop.id}:plain-visit-1`,
      offsetSeconds: 1,
    });
    expect(none.isError).toBe(true);
    expect(none.text).toMatch(/no recording/);
    expect((await call('get_page_text_at', { sessionId })).text).toMatch(/at.*offsetSeconds/);

    // Another project's recording is refused and audited, like every other tool.
    await ingest(h, blog.publicKey, { session: 'blog-recorded', events: [{ ts: t0, path: '/' }] });
    await sendChunk(blog.publicKey, 'blog-recorded', 0, [meta(t0), snapshot(t0 + 10)]);
    const denied = await call('get_session_story', { sessionId: `${blog.id}:blog-recorded` });
    expect(denied.text).toMatch(/no access/);
    expect((await audit())[0]).toMatchObject({ tool: 'get_session_story', result: 'denied' });
  });

  it('stops reading a long recording at the time budget and says so', async () => {
    await setup();
    const t0 = Date.now() - 300_000;
    await ingest(h, shop.publicKey, {
      session: 'long-visit-1',
      events: [{ ts: t0, path: '/checkout' }],
    });
    for (let seq = 0; seq < 4; seq++) {
      await sendChunk(shop.publicKey, 'long-visit-1', seq, [
        meta(t0 + seq * 60_000),
        snapshot(t0 + seq * 60_000 + 10),
        click(t0 + seq * 60_000 + 1_000, 16),
      ]);
    }
    let now = 0;
    const slowClock = () => (now += TEXT_BUDGET_MS / 2 + 1); // every check costs over half the budget
    const story = h.container.inject(ReplayService).story(`${shop.id}:long-visit-1`, [], slowClock);
    expect(story.lines.filter((l) => l.kind === 'click').length).toBeLessThan(4);
    expect(story.notes.join(' ')).toMatch(/time limit/);
  });

  it('turns bad input into a tool error, not a crash', async () => {
    await setup();
    const res = await call('list_issues', { projectId: shop.id, since: 'yesterday-ish' });
    expect(res.isError).toBe(true);
    expect(res.text).toMatch(/not a valid date/);
    expect((await audit())[0]).toMatchObject({ result: 'error' });
  });

  it('limits calls per token', async () => {
    await setup({ overrides: [override(McpLimits, { perToken: new RateLimiter(2, 60_000) })] });
    expect((await rpc('tools/list')).status).toBe(200);
    expect((await rpc('tools/list')).status).toBe(200);
    expect((await rpc('tools/list')).status).toBe(429);
  });

  it('the audit log needs the dashboard login', async () => {
    await setup();
    h.clearCookie();
    expect((await h.get('/api/ai/audit')).status).toBe(401);
  });
});

describe('rangeOf', () => {
  it('defaults to the last 7 days and validates', () => {
    const now = Date.parse('2026-12-08T12:00:00Z');
    expect(rangeOf({}, now)).toEqual({ from: now - 7 * 86_400_000, to: now });
    expect(rangeOf({ since: '2026-12-01', until: '2026-12-02' }, now)).toEqual({
      from: Date.parse('2026-12-01'),
      to: Date.parse('2026-12-02'),
    });
    expect(() => rangeOf({ since: '2026-12-02', until: '2026-12-01' }, now)).toThrow(/before/);
    expect(() => rangeOf({ since: '2020-01-01' }, now)).toThrow(/366/);
  });
});
