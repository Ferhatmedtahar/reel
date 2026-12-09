import type { Page, SettingView } from '@app/shared';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { override } from '../../core/index.ts';
import { count } from 'drizzle-orm';
import { sessions, settings as settingsTable, visitors } from '../../database/schema.ts';
import { json, makeHarness, type Harness } from '../../testing/harness.ts';
import { AlertSenderProvider, AlertTiming } from '../alerts/alert-sender.ts';
import { AlertsService } from '../alerts/alerts.service.ts';
import { decryptSecret, encryptSecret } from './settings.crypto.ts';
import { PrivacyService } from '../privacy/privacy.service.ts';
import { SettingsService } from './settings.service.ts';

const WEBHOOK = 'https://hooks.example.com/abc?token=very-secret';
const TOKEN = '123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

describe('settings', () => {
  let h: Harness;
  afterEach(async () => {
    vi.unstubAllGlobals();
    await h.close();
  });

  const start = async (env: Record<string, string> = {}) => {
    h = makeHarness({ env, overrides: [override(AlertTiming, { retryDelaysMs: [0, 0] })] });
    await h.login();
  };
  const list = async () => (await json<Page<SettingView>>(await h.get('/api/settings'))).items;
  const find = async (key: string) => (await list()).find((s) => s.key === key)!;
  const put = (key: string, value: unknown) => h.put(`/api/settings/${key}`, { value });

  it('lists every setting with its source, defaults first', async () => {
    await start();
    const items = await list();
    expect(items.map((s) => s.key)).toContain('retentionDaysEvents');
    const events = await find('retentionDaysEvents');
    expect(events).toMatchObject({ source: 'default', value: 90, locked: false, set: true });
    expect(await find('alertWebhookUrl')).toMatchObject({
      source: 'default',
      set: false,
      value: null,
    });
  });

  it('saves a number and the retention pass uses it at once', async () => {
    await start();
    expect((await put('retentionDaysEvents', 7)).status).toBe(200);
    expect(await find('retentionDaysEvents')).toMatchObject({ source: 'dashboard', value: 7 });
    expect(h.container.inject(SettingsService).number('retentionDaysEvents')).toBe(7);
  });

  it('null or empty text returns a setting to its default', async () => {
    await start();
    await put('retentionDaysReplay', 5);
    await put('retentionDaysReplay', null);
    expect(await find('retentionDaysReplay')).toMatchObject({ source: 'default', value: 30 });
    await put('telegramChatId', '@mychannel');
    await put('telegramChatId', '');
    expect((await find('telegramChatId')).set).toBe(false);
  });

  it('rejects bad values and stores nothing', async () => {
    await start();
    for (const [key, value] of [
      ['retentionDaysEvents', 0],
      ['retentionDaysEvents', 3651],
      ['retentionDaysEvents', 1.5],
      ['retentionDaysEvents', '30'],
      ['alertWebhookUrl', 'not a url'],
      ['alertWebhookUrl', 'javascript:alert(1)'],
      ['alertWebhookUrl', 'ftp://x.example.com'],
      ['telegramBotToken', 'nope'],
      ['telegramChatId', 'a b'],
      ['ingestAllowBots', 'yes'],
    ] as const) {
      const res = await put(key, value);
      expect(res.status, `${key}=${String(value)}`).toBe(400);
    }
    expect((await find('retentionDaysEvents')).source).toBe('default');
    expect((await find('alertWebhookUrl')).set).toBe(false);
  });

  it('unknown keys, missing body, and no session are refused', async () => {
    await start();
    expect((await put('SESSION_SECRET', 'x')).status).toBe(400);
    expect((await h.put('/api/settings/retentionDaysEvents', {})).status).toBe(400);
    expect((await h.get('/api/settings', { auth: false })).status).toBe(401);
    expect(
      (
        await h.call('PUT', '/api/settings/retentionDaysEvents', {
          body: { value: 5 },
          csrf: false,
        })
      ).status,
    ).toBe(403);
  });

  it('secrets are never returned and are encrypted on disk', async () => {
    await start();
    expect((await put('alertWebhookUrl', WEBHOOK)).status).toBe(200);
    const view = await find('alertWebhookUrl');
    expect(view).toMatchObject({ set: true, value: null, source: 'dashboard' });
    const body = await (await h.get('/api/settings')).text();
    expect(body).not.toContain('very-secret');
    const row = h
      .db()
      .db.select()
      .from(settingsTable)
      .all()
      .find((r) => r.key === 'alertWebhookUrl')!;
    expect(row.value).not.toContain('very-secret');
    expect(row.value.startsWith('enc:v1:')).toBe(true);
    expect(h.container.inject(SettingsService).string('alertWebhookUrl')).toBe(WEBHOOK);
  });

  it('an env variable locks the setting and the dashboard cannot change it', async () => {
    await start({ RETENTION_DAYS_EVENTS: '14' });
    expect(await find('retentionDaysEvents')).toMatchObject({
      source: 'env',
      value: 14,
      locked: true,
    });
    const res = await put('retentionDaysEvents', 3);
    expect(res.status).toBe(409);
    expect(h.container.inject(SettingsService).number('retentionDaysEvents')).toBe(14);
  });

  it('an env secret is locked and still not shown', async () => {
    await start({ ALERT_WEBHOOK_URL: WEBHOOK });
    expect(await find('alertWebhookUrl')).toMatchObject({
      source: 'env',
      locked: true,
      value: null,
      set: true,
    });
    expect((await put('alertWebhookUrl', 'https://other.example.com')).status).toBe(409);
  });

  it('a saved value that cannot be decrypted is ignored, not fatal', async () => {
    await start();
    await put('alertWebhookUrl', WEBHOOK);
    h.db().db.update(settingsTable).set({ value: 'enc:v1:AAAA' }).run();
    expect(h.container.inject(SettingsService).string('alertWebhookUrl')).toBeUndefined();
    expect((await find('alertWebhookUrl')).set).toBe(false);
  });

  it('encryption round-trips, uses a fresh nonce, and fails with another secret', () => {
    const a = encryptSecret('s'.repeat(20), 'hello');
    expect(a).not.toBe(encryptSecret('s'.repeat(20), 'hello'));
    expect(decryptSecret('s'.repeat(20), a)).toBe('hello');
    expect(decryptSecret('t'.repeat(20), a)).toBeNull();
    expect(decryptSecret('s'.repeat(20), 'plain')).toBeNull();
  });

  it('the real alert sender posts to the webhook saved in the dashboard', async () => {
    await start();
    const fetchMock = vi.fn(async () => new Response('ok', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await put('alertWebhookUrl', WEBHOOK);
    expect(await json(await h.get('/api/alerts/channels'))).toEqual({
      webhook: true,
      telegram: false,
    });
    const res = await h.post('/api/alerts/test', { channel: 'webhook' });
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(WEBHOOK);
    expect(String(init.body)).toContain('Test alert');
  });

  it('the webhook sender does not follow redirects', async () => {
    await start();
    const fetchMock = vi.fn(
      async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/' } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    await put('alertWebhookUrl', WEBHOOK);
    const res = await h.post('/api/alerts/test', { channel: 'webhook' });
    expect(res.status).toBe(400);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].redirect).toBe(
      'manual',
    );
  });

  it('telegram needs both token and chat id; the test send never echoes the token', async () => {
    await start();
    await put('telegramBotToken', TOKEN);
    expect(await json(await h.get('/api/alerts/channels'))).toEqual({
      webhook: false,
      telegram: false,
    });
    expect((await h.post('/api/alerts/test', { channel: 'telegram' })).status).toBe(400);
    await put('telegramChatId', '-100123');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('no', { status: 401 })),
    );
    const res = await h.post('/api/alerts/test', { channel: 'telegram' });
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain(TOKEN);
  });

  it('test alert: unconfigured channel and bad channel are 400, and it is not a delivery', async () => {
    await start();
    expect((await h.post('/api/alerts/test', { channel: 'webhook' })).status).toBe(400);
    expect((await h.post('/api/alerts/test', { channel: 'sms' })).status).toBe(400);
    expect((await h.post('/api/alerts/test', { channel: 'webhook' }, { auth: false })).status).toBe(
      401,
    );
  });

  it('the retention pass uses the days saved in the dashboard', async () => {
    await start();
    const project = await json<{ id: string }>(await h.post('/api/projects', { name: 'Shop' }));
    const { db } = h.db();
    const now = Date.now();
    db.insert(visitors)
      .values({ id: 'v1', projectId: project.id, anonId: 'a1', firstSeen: now, lastSeen: now })
      .run();
    db.insert(sessions)
      .values({
        id: 's1',
        projectId: project.id,
        visitorId: 'v1',
        startedAt: now - 10 * 86_400_000,
      })
      .run();
    const privacy = h.container.inject(PrivacyService);
    await privacy.runRetention(now); // default 90 days: a 10 day old session stays
    expect(db.select({ n: count() }).from(sessions).get()?.n).toBe(1);
    await put('retentionDaysEvents', 5);
    await privacy.runRetention(now);
    expect(db.select({ n: count() }).from(sessions).get()?.n).toBe(0);
  });

  it('the ingest bot filter follows the saved setting', async () => {
    await start();
    expect(h.container.inject(SettingsService).bool('ingestAllowBots')).toBe(false);
    await put('ingestAllowBots', true);
    expect(h.container.inject(SettingsService).bool('ingestAllowBots')).toBe(true);
  });

  it('alerts still resolve when only the sender is replaced', async () => {
    h = makeHarness({
      overrides: [
        override(AlertSenderProvider, {
          configured: () => ({ webhook: true, telegram: false }),
          send: async () => {},
        }),
      ],
    });
    await h.login();
    expect(h.container.inject(AlertsService).channels()).toEqual({
      webhook: true,
      telegram: false,
    });
  });
});
