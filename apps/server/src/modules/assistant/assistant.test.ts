import { afterEach, describe, expect, it } from 'vite-plus/test';
import {
  ASSISTANT_MAX_INPUT_CHARS,
  type AssistantChat,
  type AssistantChatDetail,
  type AssistantStatus,
  type AssistantStreamEvent,
  type AssistantSuggestions,
  type AuditEntry,
  type CreatedProject,
  type Page,
} from '@app/shared';
import { override } from '../../core/index.ts';
import { ingest, json, makeHarness, type Harness } from '../../testing/harness.ts';
import {
  AssistantModel,
  ModelError,
  type AssistantModelPort,
  type ModelRoundInput,
  type ModelPart,
} from './assistant.model.ts';
import { buildSuggestions } from './assistant.suggest.ts';
import { titleOf } from './assistant.service.ts';

const KEY = 'AIzaTestKeyThatIsLongEnough_123';
const CLAUDE_KEY = 'sk-ant-api03-TestKeyThatIsLongEnough_123';
const READY_ENV = { ASSISTANT_ENABLED: 'true', GEMINI_API_KEY: KEY };

/** A scripted model: each round returns the next script entry. Records what it was given. */
function fakeModel(script: ((input: ModelRoundInput) => ModelPart[] | Promise<ModelPart[]>)[]) {
  const seen: ModelRoundInput[] = [];
  let i = 0;
  const port: AssistantModelPort = {
    async round(input) {
      seen.push({ ...input, contents: structuredClone(input.contents) });
      const step = script[Math.min(i++, script.length - 1)]!;
      const parts = await step(input);
      for (const p of parts) if (p.text) input.onText(p.text);
      return { parts };
    },
  };
  return { port, seen };
}

const say = (text: string) => () => [{ text }];

let h: Harness;
let shop: CreatedProject;
let blog: CreatedProject;

afterEach(async () => {
  await h?.close();
});

async function setup(model?: AssistantModelPort, env: Record<string, string> = READY_ENV) {
  h = makeHarness({ env, overrides: model ? [override(AssistantModel, model)] : [] });
  await h.login();
  shop = await json<CreatedProject>(await h.post('/api/projects', { name: 'Shop' }));
  blog = await json<CreatedProject>(await h.post('/api/projects', { name: 'Blog' }));
}

const body = (over: Record<string, unknown> = {}) => ({
  projectId: shop.id,
  model: 'gemini-3.1-flash-lite',
  message: 'What is broken?',
  ...over,
});

/** Sends a message and reads the whole NDJSON stream. */
async function send(over: Record<string, unknown> = {}) {
  const res = await h.post('/api/assistant/messages', body(over));
  if (!res.ok) return { res, events: [] as AssistantStreamEvent[] };
  const text = await res.text();
  const events = text
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as AssistantStreamEvent);
  return { res, events };
}

const b64 = (bytes: number[] | Buffer) => Buffer.from(bytes).toString('base64');
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13];

describe('assistant: access', () => {
  it('needs the admin session and the CSRF header', async () => {
    await setup(fakeModel([say('hi')]).port);
    expect((await h.get('/api/assistant/status', { auth: false })).status).toBe(401);
    expect((await h.post('/api/assistant/messages', body(), { auth: false })).status).toBe(401);
    expect((await h.post('/api/assistant/messages', body(), { csrf: false })).status).toBe(403);
    expect((await h.get(`/api/assistant/chats?projectId=${shop.id}`, { auth: false })).status).toBe(
      401,
    );
  });

  it('is off by default: status says why and sending is refused', async () => {
    await setup(fakeModel([say('hi')]).port, {});
    const status = await json<AssistantStatus>(await h.get('/api/assistant/status'));
    expect(status).toMatchObject({ ready: false, blocker: 'disabled' });
    const res = await h.post('/api/assistant/messages', body());
    expect(res.status).toBe(409);
    expect((await json<{ error: { message: string } }>(res)).error.message).toMatch(/not set up/);
  });

  it('turned on without a key: still refused; with a key saved in Settings: ready', async () => {
    await setup(fakeModel([say('hi')]).port, {});
    await h.put('/api/settings/assistantEnabled', { value: true });
    let status = await json<AssistantStatus>(await h.get('/api/assistant/status'));
    expect(status.blocker).toBe('no_key');
    expect((await h.post('/api/assistant/messages', body())).status).toBe(409);

    await h.put('/api/settings/geminiApiKey', { value: KEY });
    status = await json<AssistantStatus>(await h.get('/api/assistant/status'));
    expect(status).toMatchObject({
      ready: true,
      blocker: null,
      models: [
        { id: 'gemini-3.1-flash-lite', provider: 'gemini' },
        { id: 'gemini-3-flash-preview', provider: 'gemini' },
      ],
      defaultModel: 'gemini-3.1-flash-lite',
    });
    // The key is never sent back.
    const settings = await json<{ items: { key: string; value: unknown }[] }>(
      await h.get('/api/settings'),
    );
    expect(settings.items.find((s) => s.key === 'geminiApiKey')?.value).toBeNull();
    expect((await send()).res.status).toBe(200);
  });
});

describe('assistant: limits', () => {
  it('rejects a message over the limit, empty messages, and too many attachments', async () => {
    await setup(fakeModel([say('hi')]).port);
    const long = 'x'.repeat(ASSISTANT_MAX_INPUT_CHARS + 1);
    expect((await h.post('/api/assistant/messages', body({ message: long }))).status).toBe(400);
    expect((await h.post('/api/assistant/messages', body({ message: '   ' }))).status).toBe(400);
    const file = { name: 'a.png', type: 'image/png', data: b64(PNG) };
    expect(
      (await h.post('/api/assistant/messages', body({ attachments: [file, file, file, file] })))
        .status,
    ).toBe(400);
  });

  it('rejects an image whose bytes do not match its type, and bad text files', async () => {
    await setup(fakeModel([say('hi')]).port);
    const fake = { name: 'evil.png', type: 'image/png', data: b64(Buffer.from('<svg onload=x>')) };
    const res = await h.post('/api/assistant/messages', body({ attachments: [fake] }));
    expect(res.status).toBe(400);
    expect((await json<{ error: { message: string } }>(res)).error.message).toMatch(/not a valid/);
    const binary = { name: 'x.log', type: 'text/plain', data: b64([0x61, 0, 0x62]) };
    expect((await h.post('/api/assistant/messages', body({ attachments: [binary] }))).status).toBe(
      400,
    );
  });

  it('rejects an oversized body before parsing it', async () => {
    await setup(fakeModel([say('hi')]).port);
    const res = await h.call('POST', '/api/assistant/messages', {
      headers: { 'content-length': String(20 * 1024 * 1024) },
      body: body(),
    });
    expect(res.status).toBe(413);
  });

  it('only allows models from the allowlist', async () => {
    await setup(fakeModel([say('hi')]).port);
    const res = await h.post('/api/assistant/messages', body({ model: 'gemini-ultra-max' }));
    expect(res.status).toBe(400);
  });

  it('allows 5 messages a minute, then 429 with Retry-After', async () => {
    await setup(fakeModel([say('ok')]).port);
    for (let i = 0; i < 5; i++) expect((await send()).res.status).toBe(200);
    const res = await h.post('/api/assistant/messages', body());
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('one reply at a time per admin', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    await setup(
      fakeModel([
        async () => {
          await gate;
          return [{ text: 'slow' }];
        },
      ]).port,
    );
    const first = await h.post('/api/assistant/messages', body());
    expect(first.status).toBe(200);
    const second = await h.post('/api/assistant/messages', body());
    expect(second.status).toBe(409);
    release();
    await first.text();
    expect((await send()).res.status).toBe(200);
  });
});

describe('assistant: replies, tools and history', () => {
  it('streams a reply and stores the chat with its messages', async () => {
    const model = fakeModel([() => [{ text: 'All ' }, { text: 'good.' }]]);
    await setup(model.port);
    const png = { name: 'screen.png', type: 'image/png', data: b64(PNG) };
    const { events } = await send({ message: 'Is checkout ok?', attachments: [png] });
    expect(events.map((e) => e.type)).toEqual(['chat', 'phase', 'phase', 'delta', 'delta', 'done']);
    const done = events.at(-1) as Extract<AssistantStreamEvent, { type: 'done' }>;
    expect(done.message).toMatchObject({ role: 'assistant', text: 'All good.', error: null });

    // The model got the image and the question, with the system prompt naming the project.
    const last = model.seen[0]!.contents.at(-1)!;
    expect(last.parts[0]!.inlineData?.mimeType).toBe('image/png');
    expect(last.parts.at(-1)!.text).toBe('Is checkout ok?');
    expect(model.seen[0]!.system).toContain('"Shop"');
    expect(model.seen[0]!.apiKey).toBe(KEY);

    const chats = await json<Page<AssistantChat>>(
      await h.get(`/api/assistant/chats?projectId=${shop.id}`),
    );
    expect(chats.items).toHaveLength(1);
    expect(chats.items[0]!.title).toBe('Is checkout ok?');
    const detail = await json<AssistantChatDetail>(
      await h.get(`/api/assistant/chats/${chats.items[0]!.id}`),
    );
    expect(detail.messages.map((m) => [m.role, m.text])).toEqual([
      ['user', 'Is checkout ok?'],
      ['assistant', 'All good.'],
    ]);
    // Attachment names are kept, bytes are not.
    expect(detail.messages[0]!.attachments).toEqual([{ name: 'screen.png', type: 'image/png' }]);
    expect(JSON.stringify(detail)).not.toContain(png.data);

    // The other project has no chats.
    const other = await json<Page<AssistantChat>>(
      await h.get(`/api/assistant/chats?projectId=${blog.id}`),
    );
    expect(other.items).toHaveLength(0);
  });

  it('continues a chat with its history, and refuses a chat from another project', async () => {
    const model = fakeModel([say('first answer'), say('second answer')]);
    await setup(model.port);
    const { events } = await send({ message: 'one' });
    const chat = (events[0] as Extract<AssistantStreamEvent, { type: 'chat' }>).chat;
    await send({ message: 'two', chatId: chat.id });
    const contents = model.seen[1]!.contents;
    expect(contents.map((c) => [c.role, c.parts.at(-1)!.text])).toEqual([
      ['user', 'one'],
      ['model', 'first answer'],
      ['user', 'two'],
    ]);
    const res = await h.post(
      '/api/assistant/messages',
      body({ chatId: chat.id, projectId: blog.id }),
    );
    expect(res.status).toBe(404);
  });

  it('runs our MCP tools, scoped to the chat project, and audits them as Assistant', async () => {
    const now = Date.now();
    const model = fakeModel([
      () => [
        { functionCall: { id: 'c1', name: 'list_projects', args: {} } },
        { functionCall: { id: 'c2', name: 'get_overview', args: { projectId: blog.id } } },
        { functionCall: { id: 'c3', name: 'list_issues', args: { projectId: 'x'.repeat(500) } } },
      ],
      say('Done looking.'),
    ]);
    await setup(model.port);
    await ingest(h, shop.publicKey, {
      events: [{ type: 'error', ts: now, props: { name: 'Error', message: 'boom' } }],
    });
    const { events } = await send();
    expect(events.filter((e) => e.type === 'phase' && e.phase === 'tool')).toHaveLength(3);
    const done = events.at(-1) as Extract<AssistantStreamEvent, { type: 'done' }>;
    expect(done.message.tools.map((t) => ({ name: t.name, ok: t.ok }))).toEqual([
      { name: 'list_projects', ok: true },
      { name: 'get_overview', ok: false },
      { name: 'list_issues', ok: false },
    ]);

    // Each call is streamed as a step with its arguments, duration and a short preview.
    const starts = events.filter((e) => e.type === 'tool_start');
    const ends = events.filter((e) => e.type === 'tool_end');
    expect(starts).toHaveLength(3);
    expect(ends.map((e) => (e as Extract<AssistantStreamEvent, { type: 'tool_end' }>).ok)).toEqual([
      true,
      false,
      false,
    ]);
    expect(done.message.tools[1]!.args).toContain(blog.id);
    expect(done.message.tools[0]!.preview).toContain(shop.id);
    expect(typeof done.message.tools[0]!.ms).toBe('number');

    // The second round got the tool answers back, after the model's own parts.
    const second = model.seen[1]!.contents;
    const answers = second.at(-1)!.parts.map((p) => p.functionResponse!);
    expect(answers[0]!.response!.output).toContain(shop.id);
    expect(answers[0]!.response!.output).not.toContain(blog.id);
    expect(answers[1]!.response!.error).toMatch(/outside this chat/);
    expect(answers[2]!.response!.error).toMatch(/Invalid arguments/);
    expect(second.at(-2)!.role).toBe('model');

    const audit = await json<Page<AuditEntry>>(await h.get('/api/ai/audit'));
    const mine = audit.items.filter((a) => a.actor === 'Assistant');
    expect(mine.map((a) => [a.tool, a.result])).toEqual(
      expect.arrayContaining([
        ['list_projects', 'ok'],
        ['get_overview', 'denied'],
      ]),
    );
  });

  it('tool declarations are plain JSON Schema objects', async () => {
    const model = fakeModel([say('ok')]);
    await setup(model.port);
    await send();
    const tools = model.seen[0]!.tools;
    expect(tools.length).toBeGreaterThan(10);
    for (const t of tools) {
      expect(t.parameters.type).toBe('object');
      expect(t.parameters).not.toHaveProperty('$schema');
    }
  });

  it('stops a reply that keeps calling tools', async () => {
    const model = fakeModel([() => [{ functionCall: { name: 'list_projects', args: {} } }]]);
    await setup(model.port);
    const { events } = await send();
    const last = events.at(-1)!;
    expect(last.type).toBe('error');
    const used = (last as Extract<AssistantStreamEvent, { type: 'error' }>).saved!.tools;
    expect(used.length).toBeLessThanOrEqual(8);
  });

  it('a model failure is saved and streamed as a safe error', async () => {
    const model = fakeModel([
      () => {
        throw new ModelError('Gemini refused the API key.');
      },
    ]);
    await setup(model.port);
    const { events } = await send();
    expect(events.at(-1)).toMatchObject({ type: 'error', message: 'Gemini refused the API key.' });
    // The slot is free again.
    expect((await send()).res.status).toBe(200);
  });

  it('deletes a chat; another admin session cannot see a missing one', async () => {
    await setup(fakeModel([say('ok')]).port);
    const { events } = await send();
    const chat = (events[0] as Extract<AssistantStreamEvent, { type: 'chat' }>).chat;
    expect((await h.del(`/api/assistant/chats/${chat.id}`)).status).toBe(204);
    expect((await h.get(`/api/assistant/chats/${chat.id}`)).status).toBe(404);
    expect((await h.del(`/api/assistant/chats/${chat.id}`)).status).toBe(404);
  });

  it('deleting the project deletes its chats', async () => {
    await setup(fakeModel([say('ok')]).port);
    const { events } = await send();
    const chat = (events[0] as Extract<AssistantStreamEvent, { type: 'chat' }>).chat;
    await h.del(`/api/projects/${shop.id}`);
    expect((await h.get(`/api/assistant/chats/${chat.id}`)).status).toBe(404);
  });
});

describe('assistant: suggestions', () => {
  it('the endpoint reflects a new error in the project', async () => {
    await setup(fakeModel([say('ok')]).port);
    const quiet = await json<AssistantSuggestions>(
      await h.get(`/api/assistant/suggestions?projectId=${shop.id}`),
    );
    expect(quiet.attention).toBe(false);
    await ingest(h, shop.publicKey, {
      events: [
        { type: 'error', ts: Date.now(), props: { name: 'TypeError', message: 'x is undefined' } },
      ],
    });
    const loud = await json<AssistantSuggestions>(
      await h.get(`/api/assistant/suggestions?projectId=${shop.id}`),
    );
    expect(loud.attention).toBe(true);
    expect(loud.headline).toMatch(/1 new error/);
    expect(loud.suggestions[0]!.tone).toBe('alert');
    expect(loud.suggestions.length).toBeLessThanOrEqual(4);
  });

  it('builds headlines from numbers', () => {
    const now = 10 * 86_400_000;
    const issue = (over: object) => ({
      id: 'i',
      projectId: 'p',
      title: 'Boom',
      status: 'open' as const,
      firstSeen: now - 1000,
      lastSeen: now,
      count: 3,
      usersAffected: 1,
      ...over,
    });
    const totals = (errors: number, sessions = 10) => ({
      users: 1,
      sessions,
      pageviews: 1,
      requests: 1,
      errors,
      avgSessionMs: 1,
    });
    const quiet = buildSuggestions(
      { totals: () => totals(0), openIssues: () => [], sessionsWithErrors: () => 0 },
      now,
    );
    expect(quiet.headline).toMatch(/^All quiet/);
    expect(quiet.suggestions.every((s) => s.tone === 'info')).toBe(true);

    const spike = buildSuggestions(
      {
        totals: (from) => (from >= now - 86_400_000 ? totals(30) : totals(10)),
        openIssues: () => [issue({ firstSeen: 0, count: 50, title: 'Old' })],
        sessionsWithErrors: () => 4,
      },
      now,
    );
    expect(spike.headline).toMatch(/^Errors are up \(\+200%\)/);
    expect(spike.attention).toBe(true);
  });
});

describe('titleOf', () => {
  it('keeps the first line and cuts long ones at a word', () => {
    expect(titleOf('  Why is checkout slow?\nmore')).toBe('Why is checkout slow?');
    const t = titleOf('word '.repeat(40));
    expect(t.length).toBeLessThanOrEqual(60);
    expect(t.endsWith('…')).toBe(true);
  });
});

describe('assistant: pinning', () => {
  it('pins and unpins; pinned chats leave the recent list and come back', async () => {
    await setup(fakeModel([say('ok')]).port);
    const first = (await send({ message: 'first' })).events[0] as Extract<
      AssistantStreamEvent,
      { type: 'chat' }
    >;
    await send({ message: 'second' });
    const pinned = await json<AssistantChat>(
      await h.patch(`/api/assistant/chats/${first.chat.id}`, { pinned: true }),
    );
    expect(pinned.pinned).toBe(true);

    const pins = await json<{ items: AssistantChat[] }>(
      await h.get(`/api/assistant/chats/pinned?projectId=${shop.id}`),
    );
    expect(pins.items.map((c) => c.title)).toEqual(['first']);
    const recent = await json<Page<AssistantChat>>(
      await h.get(`/api/assistant/chats?projectId=${shop.id}`),
    );
    expect(recent.items.map((c) => c.title)).toEqual(['second']);

    await h.patch(`/api/assistant/chats/${first.chat.id}`, { pinned: false });
    const after = await json<Page<AssistantChat>>(
      await h.get(`/api/assistant/chats?projectId=${shop.id}`),
    );
    expect(after.items.map((c) => c.title).sort()).toEqual(['first', 'second']);
  });

  it('needs CSRF, checks ownership and validates the body', async () => {
    await setup(fakeModel([say('ok')]).port);
    const chat = ((await send()).events[0] as Extract<AssistantStreamEvent, { type: 'chat' }>).chat;
    expect(
      (await h.patch(`/api/assistant/chats/${chat.id}`, { pinned: true }, { csrf: false })).status,
    ).toBe(403);
    expect((await h.patch(`/api/assistant/chats/nope`, { pinned: true })).status).toBe(404);
    expect((await h.patch(`/api/assistant/chats/${chat.id}`, { pinned: 'yes' })).status).toBe(400);
  });
});

describe('assistant: thoughts', () => {
  it('streams the thought summary apart from the answer and keeps it with the message', async () => {
    const port: AssistantModelPort = {
      async round(input) {
        input.onThought?.('**Looking at errors**');
        input.onText('Answer.');
        return { parts: [{ text: '**Looking at errors**', thought: true }, { text: 'Answer.' }] };
      },
    };
    await setup(port);
    const { events } = await send();
    expect(events.filter((e) => e.type === 'thought')).toHaveLength(1);
    const done = events.at(-1) as Extract<AssistantStreamEvent, { type: 'done' }>;
    expect(done.message.text).toBe('Answer.');
    expect(done.message.thoughts).toBe('**Looking at errors**');
  });
});

describe('assistant: providers', () => {
  it('offers only models whose provider has a key, and routes by model id', async () => {
    const model = fakeModel([say('ok')]);
    await setup(model.port, { ...READY_ENV, ASSISTANT_ANTHROPIC_API_KEY: CLAUDE_KEY });
    const status = await json<AssistantStatus>(await h.get('/api/assistant/status'));
    expect(status.models.map((m) => m.id)).toEqual([
      'gemini-3.1-flash-lite',
      'gemini-3-flash-preview',
      'claude-sonnet-5-5',
      'claude-opus-5-5',
    ]);
    await send({ model: 'claude-sonnet-5-5' });
    // The service hands the Claude key to the Claude model, and the Gemini key to Gemini models.
    expect(model.seen[0]!.apiKey).toBe(CLAUDE_KEY);
    await send({ model: 'gemini-3.1-flash-lite' });
    expect(model.seen[1]!.apiKey).toBe(KEY);
  });

  it('a Claude-only setup works, and a model without its key is refused', async () => {
    const model = fakeModel([say('ok')]);
    await setup(model.port, { ASSISTANT_ENABLED: 'true', ASSISTANT_ANTHROPIC_API_KEY: CLAUDE_KEY });
    const status = await json<AssistantStatus>(await h.get('/api/assistant/status'));
    expect(status).toMatchObject({ ready: true, defaultModel: 'claude-sonnet-5-5' });
    expect(status.models.every((m) => m.provider === 'anthropic')).toBe(true);
    const res = await h.post('/api/assistant/messages', body({ model: 'gemini-3.1-flash-lite' }));
    expect(res.status).toBe(400);
  });

  it('the Claude key is stored encrypted and never returned', async () => {
    await setup(fakeModel([say('ok')]).port, { ASSISTANT_ENABLED: 'true' });
    expect((await h.put('/api/settings/anthropicApiKey', { value: 'not-a-key' })).status).toBe(400);
    await h.put('/api/settings/anthropicApiKey', { value: CLAUDE_KEY });
    const settings = await json<{ items: { key: string; value: unknown; set: boolean }[] }>(
      await h.get('/api/settings'),
    );
    expect(settings.items.find((s) => s.key === 'anthropicApiKey')).toMatchObject({
      value: null,
      set: true,
    });
    const status = await json<AssistantStatus>(await h.get('/api/assistant/status'));
    expect(status.ready).toBe(true);
  });
});
