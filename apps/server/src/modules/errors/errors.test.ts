import type {
  AlertDelivery,
  AlertRule,
  CreatedProject,
  Issue,
  IssueDetail,
  Occurrence,
  Page,
} from '@app/shared';
import { count } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { override } from '../../core/index.ts';
import { requests, sessions } from '../../database/schema.ts';
import { ingest, ingestServer, json, type Harness } from '../../testing/harness.ts';
import {
  AlertSenderProvider,
  AlertTiming,
  type AlertPayload,
  type AlertSender,
} from '../alerts/alert-sender.ts';
import { AlertsModule } from '../alerts/alerts.module.ts';
import { AlertsScheduler } from '../alerts/alerts.scheduler.ts';
import { AlertsService } from '../alerts/alerts.service.ts';

const DAY = 86_400_000;
const STACK = `TypeError: Cannot read properties of undefined
    at renderCart (https://shop.test/assets/cart-3fA9xQ2b.js:10:15)
    at onClick (https://shop.test/assets/cart-3fA9xQ2b.js:90:3)`;

describe('errors, issues and alerts', () => {
  let h: Harness;
  let project: CreatedProject;
  let sent: { channel: string; payload: AlertPayload }[];
  let failures: number; // how many sends should fail before one succeeds
  let alwaysFail = false;
  let channels = { webhook: true, telegram: true };
  const now = Date.now();

  const fakeSender: AlertSender = {
    configured: () => channels,
    async send(channel, payload) {
      if (alwaysFail || failures > 0) {
        failures -= 1;
        throw new Error('HTTP 500');
      }
      sent.push({ channel, payload });
    },
  };

  beforeEach(async () => {
    sent = [];
    failures = 0;
    alwaysFail = false;
    channels = { webhook: true, telegram: true };
    const { makeHarness } = await import('../../testing/harness.ts');
    h = makeHarness({
      overrides: [
        override(AlertSenderProvider, fakeSender),
        override(AlertTiming, { retryDelaysMs: [0, 0] }),
      ],
    });
    await h.login();
    project = await json<CreatedProject>(await h.post('/api/projects', { name: 'Shop' }));
  });
  afterEach(async () => {
    await h.container.inject(AlertsService).idle();
    await h.close();
  });

  const fail = (
    message: string,
    o: { visitor?: string; ts?: number; stack?: string; path?: string } = {},
  ) =>
    ingest(h, project.publicKey, {
      anon: o.visitor ?? 'anon-visitor-1',
      session: `sess-${o.visitor ?? 'anon-visitor-1'}`,
      events: [
        {
          type: 'error',
          ts: o.ts ?? now - 1000,
          path: o.path ?? '/cart',
          props: { name: 'TypeError', message, stack: o.stack ?? STACK },
        },
      ],
    });

  const settle = () => h.container.inject(AlertsService).idle();
  const issues = async (query = '') => {
    const q = new URLSearchParams({
      projectId: project.id,
      from: String(now - 7 * DAY),
      to: String(now + DAY),
    });
    return json<Page<Issue>>(await h.get(`/api/issues?${q}${query}`));
  };

  it('groups similar errors into one issue and counts people once', async () => {
    await fail('Cannot read item 42');
    await fail('Cannot read item 7');
    await fail('Cannot read item 9', { visitor: 'anon-visitor-2' });
    const { items } = await issues();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      title: 'TypeError: Cannot read item 42',
      status: 'open',
      count: 3,
      usersAffected: 2,
    });
    const { db } = h.db();
    expect(
      db
        .select()
        .from(sessions)
        .all()
        .reduce((n, s) => n + s.errors, 0),
    ).toBe(3);
  });

  it('separates different bugs', async () => {
    await fail('first thing broke');
    await fail('second thing broke', { stack: STACK.replace('renderCart', 'renderOther') });
    expect((await issues()).items).toHaveLength(2);
  });

  it('a retried batch changes nothing', async () => {
    const batch = {
      batch_id: 'batch-retry-01',
      sent_at: Date.now(),
      sdk: { name: 't', version: '0' },
      session_id: 'sess-retry-01',
      anon_id: 'anon-retry-01',
      user_id: null,
      events: [
        {
          id: 'evt-retry-0001',
          type: 'error',
          ts: Date.now() - 500,
          url: 'https://shop.test/cart',
          props: { name: 'Error', message: 'boom' },
        },
      ],
    };
    const send = () =>
      h.app.request('/v1/e', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-project-key': project.publicKey,
          'user-agent': 'Mozilla/5.0 Chrome/130.0',
        },
        body: JSON.stringify(batch),
      });
    expect((await send()).status).toBe(202);
    expect((await send()).status).toBe(202);
    await settle();
    expect((await issues()).items[0]).toMatchObject({ count: 1, usersAffected: 1 });
    expect(sent).toHaveLength(2); // one new-issue alert per channel, not four
  });

  describe('alerts', () => {
    it('a new issue sends one alert per channel with title, route, counts and a link', async () => {
      await fail('Cannot read item 42');
      await settle();
      expect(sent.map((s) => s.channel).sort()).toEqual(['telegram', 'webhook']);
      const { payload } = sent[0]!;
      expect(payload).toMatchObject({
        event: 'new_issue',
        project: { id: project.id, name: 'Shop' },
        route: '/cart',
        issue: { title: 'TypeError: Cannot read item 42', count: 1, usersAffected: 1 },
      });
      // An error alert opens the replay at the moment of the error.
      expect(payload.url).toMatch(/^https:\/\/analytics\.example\.com\/sessions\/.+\?at=\d+$/);
      expect(payload.text).toContain('New issue in Shop');
    });

    it('a repeat of the same issue does not alert again (cooldown and not new)', async () => {
      await fail('Cannot read item 1');
      await fail('Cannot read item 2');
      await settle();
      expect(sent).toHaveLength(2);
    });

    it('a resolved issue that happens again reopens as a regression and alerts', async () => {
      await fail('boom 1');
      const [issue] = (await issues()).items;
      await h.patch(`/api/issues/${issue!.id}`, { status: 'resolved' });
      await settle();
      sent.length = 0;
      await fail('boom 2');
      await settle();
      const reopened = await json<IssueDetail>(await h.get(`/api/issues/${issue!.id}`));
      expect(reopened.status).toBe('open');
      expect(sent.map((s) => s.payload.event)).toEqual(['regression', 'regression']);
    });

    it('an ignored issue never alerts', async () => {
      await fail('boom 1');
      await settle();
      const [issue] = (await issues()).items;
      await h.patch(`/api/issues/${issue!.id}`, { status: 'ignored' });
      sent.length = 0;
      await fail('boom 2');
      await settle();
      expect(sent).toHaveLength(0);
      expect((await issues()).items[0]?.status).toBe('ignored');
    });

    it('a spike alerts when the rule threshold is reached', async () => {
      const rules = await json<Page<AlertRule>>(
        await h.get(`/api/alerts/rules?projectId=${project.id}`),
      );
      for (const r of rules.items.filter((x) => x.type === 'spike')) {
        await h.patch(`/api/alerts/rules/${r.id}`, { config: { threshold: 3 } });
      }
      await fail('boom 1');
      await settle();
      sent.length = 0;
      await fail('boom 2');
      expect(sent).toHaveLength(0);
      await fail('boom 3');
      await settle();
      expect(sent.map((s) => s.payload.event)).toEqual(['spike', 'spike']);
    });

    it('retries a failing send and records the attempts', async () => {
      failures = 4; // both channels send at once: each fails twice, then succeeds on the third try
      await fail('boom');
      await settle();
      const d = await json<Page<AlertDelivery>>(
        await h.get(`/api/alerts/deliveries?projectId=${project.id}`),
      );
      expect(d.items).toHaveLength(2);
      expect(d.items.map((x) => x.status)).toEqual(['sent', 'sent']);
      expect(Math.max(...d.items.map((x) => x.attempts))).toBe(3);
    });

    it('gives up after three tries, logs it as failed, and ingest was never affected', async () => {
      alwaysFail = true;
      const res = await fail('boom');
      expect(res.status).toBe(202);
      await settle();
      const d = await json<Page<AlertDelivery>>(
        await h.get(`/api/alerts/deliveries?projectId=${project.id}`),
      );
      expect(d.items.map((x) => [x.status, x.attempts])).toEqual([
        ['failed', 3],
        ['failed', 3],
      ]);
      expect((await issues()).items).toHaveLength(1);
    });

    it('a global limit stops a flood of new issues', async () => {
      for (let i = 0; i < 14; i++) {
        await fail(`distinct problem ${'x'.repeat(i + 1)}`, {
          stack: STACK.replaceAll('renderCart', `fn${i}`),
        });
      }
      await settle();
      expect(sent.length).toBe(20); // 10 issues x 2 channels, then the brake
      const d = await json<Page<AlertDelivery>>(
        await h.get(`/api/alerts/deliveries?projectId=${project.id}&limit=200`),
      );
      expect(d.items.filter((x) => x.status === 'rate_limited').length).toBe(8);
    });

    it('stays quiet for channels that are not configured, and can be switched off per rule', async () => {
      channels = { webhook: true, telegram: false };
      await fail('boom');
      await settle();
      expect(sent.map((s) => s.channel)).toEqual(['webhook']);

      const rules = await json<Page<AlertRule>>(
        await h.get(`/api/alerts/rules?projectId=${project.id}`),
      );
      const off = rules.items.find((r) => r.type === 'new_issue' && r.channel === 'webhook')!;
      const res = await h.patch(`/api/alerts/rules/${off.id}`, { enabled: false });
      expect(((await res.json()) as AlertRule).enabled).toBe(false);
      sent.length = 0;
      await fail('another', { stack: STACK.replace('renderCart', 'other') });
      await settle();
      expect(sent).toHaveLength(0);
    });

    it('alerts when most recent browser requests fail, and files the requests', async () => {
      const events = Array.from({ length: 24 }, (_, i) => ({
        type: 'request',
        ts: now - 2000 + i,
        path: '/checkout',
        props: {
          method: 'POST',
          target: `https://shop.test/api/orders/${i}`,
          status: i < 14 ? 500 : 200,
          duration_ms: 120,
          request_id: `req-${i}`,
        },
      }));
      await ingest(h, project.publicKey, { events });
      await settle();
      expect(sent).toHaveLength(0); // checked on the scheduler tick, not during ingest
      expect(h.container.inject(AlertsService).checkPending()).toBe(1);
      await settle();
      expect(sent.map((s) => s.payload.event)).toEqual(['failing_requests', 'failing_requests']);
      expect(h.container.inject(AlertsService).checkPending()).toBe(0); // nothing new since
      const { db } = h.db();
      expect(db.select({ n: count() }).from(requests).get()?.n).toBe(24);
      expect(db.select().from(requests).all()[0]).toMatchObject({
        source: 'browser',
        method: 'POST',
        route: '/api/orders/:id',
      });
    });
  });

  describe('alert scheduler', () => {
    it('a backend batch of failing requests alerts on the next tick, once per cooldown', async () => {
      const reqs = Array.from({ length: 22 }, (_, i) => ({
        type: 'request',
        method: 'GET',
        route: '/api/orders',
        status: i < 15 ? 503 : 200,
        duration_ms: 40,
      }));
      expect((await ingestServer(h, project.secretKey, reqs)).status).toBe(202);
      await settle();
      expect(sent).toHaveLength(0);
      const scheduler = h.container.injectFor(AlertsModule)(AlertsScheduler);
      scheduler.tick();
      await settle();
      expect(sent.map((s) => s.payload.event)).toEqual(['failing_requests', 'failing_requests']);
      // More failures inside the cooldown: checked again, nothing new is sent.
      await ingestServer(h, project.secretKey, reqs);
      scheduler.tick();
      await settle();
      expect(sent).toHaveLength(2);
    });

    it('healthy traffic and quiet projects send nothing', async () => {
      const ok = Array.from({ length: 30 }, () => ({
        type: 'request',
        method: 'GET',
        route: '/api/ok',
        status: 200,
        duration_ms: 5,
      }));
      await ingestServer(h, project.secretKey, ok);
      h.container.injectFor(AlertsModule)(AlertsScheduler).tick();
      h.container.injectFor(AlertsModule)(AlertsScheduler).tick();
      await settle();
      expect(sent).toHaveLength(0);
    });
  });

  describe('issue API', () => {
    it('lists by status, shows detail with the latest stack and alerts sent, pages occurrences', async () => {
      await fail('boom 1', { ts: now - 3000 });
      await fail('boom 2', { ts: now - 2000 });
      await fail('boom 3', { ts: now - 1000 });
      await settle();
      const [issue] = (await issues()).items;

      expect((await issues('&status=resolved')).items).toHaveLength(0);
      expect((await issues('&status=open')).items).toHaveLength(1);

      const detail = await json<IssueDetail>(await h.get(`/api/issues/${issue!.id}`));
      expect(detail.latest).toMatchObject({ message: 'boom 3', route: '/cart' });
      expect(detail.latest?.stack).toContain('renderCart');
      expect(detail.alerts.map((a) => a.type)).toEqual(['new_issue', 'new_issue']);

      const first = await json<Page<Occurrence>>(
        await h.get(`/api/issues/${issue!.id}/occurrences?limit=2`),
      );
      expect(first.items.map((o) => o.message)).toEqual(['boom 3', 'boom 2']);
      const next = await json<Page<Occurrence>>(
        await h.get(`/api/issues/${issue!.id}/occurrences?limit=2&cursor=${first.nextCursor}`),
      );
      expect(next.items.map((o) => o.message)).toEqual(['boom 1']);
      expect(next.nextCursor).toBeNull();
    });

    it('404s unknown issues and rejects a bad status', async () => {
      expect((await h.get('/api/issues/nope')).status).toBe(404);
      expect((await h.patch('/api/issues/nope', { status: 'resolved' })).status).toBe(404);
      await fail('boom');
      const [issue] = (await issues()).items;
      expect((await h.patch(`/api/issues/${issue!.id}`, { status: 'bogus' })).status).toBe(400);
    });

    it('is protected: no session means 401', async () => {
      h.clearCookie();
      expect((await h.get('/api/issues?projectId=x&from=0&to=1')).status).toBe(401);
      expect((await h.get('/api/alerts/channels')).status).toBe(401);
    });
  });
});

void vi;
