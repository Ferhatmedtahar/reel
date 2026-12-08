import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CSRF_HEADER, CSRF_VALUE } from '@app/shared';
import { Config, loadConfig } from '../config/config.ts';
import { override, type BootstrapOptions } from '../core/index.ts';
import { createServer } from '../create-server.ts';
import { Db } from '../database/database.provider.ts';
import { sessions, visitors } from '../database/schema.ts';

export const PASSWORD = 'correct-horse-battery';

interface CallOptions {
  body?: unknown;
  /** Send the session cookie (default true once logged in). */
  auth?: boolean;
  /** Send the CSRF header (default true). */
  csrf?: boolean;
  headers?: Record<string, string>;
}

/** A real app on a real temp SQLite file. No sockets: requests go straight into `app.request`. */
export function makeHarness(
  options: {
    dataDir?: string;
    password?: string;
    env?: Record<string, string>;
    overrides?: BootstrapOptions['overrides'];
  } = {},
) {
  const ownsDir = !options.dataDir;
  const dir = options.dataDir ?? mkdtempSync(join(tmpdir(), 'app-int-'));
  const config = loadConfig({
    PUBLIC_URL: 'https://analytics.example.com',
    ADMIN_PASSWORD: options.password ?? PASSWORD,
    SESSION_SECRET: 'a-long-enough-secret-for-tests',
    DATA_DIR: dir,
    PUBLIC_DIR: dir,
    LOG_LEVEL: 'silent',
    ...options.env,
  });
  const { app, container } = createServer({
    overrides: [override(Config, config), ...(options.overrides ?? [])],
  });
  let cookie = '';

  const call = (method: string, path: string, o: CallOptions = {}): Promise<Response> => {
    const headers: Record<string, string> = { ...o.headers };
    if (o.csrf !== false) headers[CSRF_HEADER] = CSRF_VALUE;
    if (o.auth !== false && cookie) headers.cookie = cookie;
    if (o.body !== undefined) headers['content-type'] = 'application/json';
    return Promise.resolve(
      app.request(path, {
        method,
        headers,
        body: o.body === undefined ? undefined : JSON.stringify(o.body),
      }),
    );
  };

  return {
    app,
    container,
    dir,
    config,
    db: () => container.inject(Db),
    call,
    get: (path: string, o?: CallOptions) => call('GET', path, o),
    post: (path: string, body?: unknown, o?: CallOptions) => call('POST', path, { ...o, body }),
    put: (path: string, body?: unknown, o?: CallOptions) => call('PUT', path, { ...o, body }),
    patch: (path: string, body?: unknown, o?: CallOptions) => call('PATCH', path, { ...o, body }),
    del: (path: string, o?: CallOptions) => call('DELETE', path, o),
    async login(password: string = PASSWORD): Promise<Response> {
      const res = await call('POST', '/api/auth/login', { body: { password }, auth: false });
      const set = res.headers.get('set-cookie');
      if (res.ok && set) cookie = set.split(';')[0] ?? '';
      return res;
    },
    cookie: () => cookie,
    clearCookie() {
      cookie = '';
    },
    async close() {
      await container.close();
      if (ownsDir) rmSync(dir, { recursive: true, force: true });
    },
  };
}

export type Harness = ReturnType<typeof makeHarness>;

export async function json<T = unknown>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
let ingestCounter = 0;

export interface IngestSpec {
  anon?: string;
  session?: string;
  user?: string | null;
  viewport?: { w: number; h: number };
  /** `ts` is absolute epoch ms; the batch is sent "now", so the skew correction is a few ms. */
  events: { type?: string; ts: number; path?: string; props?: Record<string, unknown> }[];
}

/** Sends a real batch through `POST /v1/e`, the same way the SDK does. */
export function ingest(h: Harness, publicKey: string, spec: IngestSpec): Promise<Response> {
  const n = () => String(++ingestCounter).padStart(8, '0');
  return Promise.resolve(
    h.app.request('/v1/e', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-project-key': publicKey,
        'user-agent': CHROME_UA,
      },
      body: JSON.stringify({
        batch_id: `batch-${n()}`,
        sent_at: Date.now(),
        sdk: { name: 'test', version: '0' },
        session_id: spec.session ?? 'session-default',
        anon_id: spec.anon ?? 'anon-default',
        user_id: spec.user ?? null,
        ...(spec.viewport ? { viewport: spec.viewport } : {}),
        events: spec.events.map((e) => ({
          id: `evt-${n()}`,
          type: e.type ?? 'pageview',
          ts: e.ts,
          url: `https://shop.test${e.path ?? '/'}`,
          props: e.props ?? {},
        })),
      }),
    }),
  );
}

/** Sends a real backend batch through `POST /v1/server`, the same way `@app/node` does. */
export function ingestServer(
  h: Harness,
  secretKey: string,
  events: Record<string, unknown>[],
  headers: Record<string, string> = {},
): Promise<Response> {
  const n = () => String(++ingestCounter).padStart(8, '0');
  return Promise.resolve(
    h.app.request('/v1/server', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${secretKey}`,
        ...headers,
      },
      body: JSON.stringify({
        batch_id: `sbatch-${n()}`,
        sent_at: Date.now(),
        sdk: { name: '@app/node', version: '0' },
        events: events.map((e) => ({ id: `sevt-${n()}`, ts: Date.now(), ...e })),
      }),
    }),
  );
}

/** A logged-in harness. */
export async function loggedIn(): Promise<Harness> {
  const h = makeHarness();
  const res = await h.login();
  if (!res.ok) throw new Error(`login failed in test setup: ${res.status}`);
  return h;
}

/** Inserts a visitor + session directly (the sessions API arrives in M2). Returns the session id. */
export function insertSession(h: Harness, projectId: string, n = 1): string {
  const { db } = h.db();
  const visitorId = `v_${projectId}_${n}`;
  const sessionId = `s_${projectId}_${n}`;
  db.insert(visitors)
    .values({ id: visitorId, projectId, anonId: `anon_${n}`, firstSeen: 1, lastSeen: 1 })
    .run();
  db.insert(sessions).values({ id: sessionId, projectId, visitorId, startedAt: 1 }).run();
  return sessionId;
}
