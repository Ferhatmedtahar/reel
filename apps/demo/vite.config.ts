import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite-plus';

type ServerEvent =
  | { type: 'request'; method: string; status: number; duration_ms: number }
  | { type: 'error'; name: string; message: string; stack?: string }
  | {
      type: 'log';
      level: 'debug' | 'info' | 'warn' | 'error';
      message: string;
      attrs?: Record<string, unknown>;
    };

interface Endpoint {
  status: number;
  delayMs: number;
  body: unknown;
  events: (route: string) => ServerEvent[];
}

// Pretend backend routes. Each one answers the browser and, like @app/node would, reports what happened
// to POST /v1/server with the secret key, carrying the browser's trace id so the dashboard links both sides.
const ENDPOINTS: Record<string, Endpoint> = {
  '/api/demo/ok': {
    status: 200,
    delayMs: 40,
    body: { ok: true },
    events: () => [
      { type: 'log', level: 'info', message: 'order list loaded', attrs: { count: 3 } },
    ],
  },
  '/api/demo/slow': {
    status: 200,
    delayMs: 1800,
    body: { ok: true, slow: true },
    events: () => [
      {
        type: 'log',
        level: 'warn',
        message: 'search took longer than 1500 ms',
        attrs: { ms: 1800 },
      },
    ],
  },
  '/api/demo/fail': {
    status: 500,
    delayMs: 120,
    body: { error: 'demo failure' },
    events: (route) => [
      { type: 'log', level: 'error', message: 'checkout query failed', attrs: { table: 'orders' } },
      {
        type: 'error',
        name: 'DatabaseTimeoutError',
        message: 'connection to orders-db timed out after 5000 ms',
        stack: `DatabaseTimeoutError: connection to orders-db timed out after 5000 ms\n    at checkout (${route}:42:11)`,
      },
    ],
  },
};

const TRACEPARENT = /^[0-9a-f]{2}-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$/;

/** A demo is not a real product: the secret key lives in .env.local and only this Node process reads it. */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const host = (env.VITE_REPLAY_HOST || 'http://localhost:3000').replace(/\/$/, '');
  const secret = env.REPLAY_SECRET_KEY?.trim() ?? '';

  async function report(
    route: string,
    traceId: string | undefined,
    events: ServerEvent[],
  ): Promise<string> {
    if (!secret) return 'skipped: REPLAY_SECRET_KEY is not set';
    const now = Date.now();
    const body = {
      batch_id: randomUUID(),
      sent_at: now,
      sdk: { name: 'demo-backend', version: '0' },
      environment: 'demo',
      events: events.map((e) => ({ ...e, id: randomUUID(), ts: now, route, trace_id: traceId })),
    };
    try {
      const res = await fetch(`${host}/v1/server`, {
        method: 'POST',
        headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      return res.ok
        ? `sent ${events.length} event(s)`
        : `rejected with ${res.status}: ${await res.text()}`;
    } catch (e) {
      return `failed: ${(e as Error).message}`;
    }
  }

  return {
    plugins: [
      react(),
      {
        name: 'demo-api',
        configureServer(server) {
          const log = server.config.logger;
          server.middlewares.use(
            '/api/demo/status',
            (_req: IncomingMessage, res: ServerResponse) => {
              res.setHeader('content-type', 'application/json');
              res.end(JSON.stringify({ backend: secret !== '', host }));
            },
          );
          for (const [path, ep] of Object.entries(ENDPOINTS)) {
            server.middlewares.use(path, (req: IncomingMessage, res: ServerResponse) => {
              const started = Date.now();
              const header = req.headers.traceparent;
              const traceId = TRACEPARENT.exec(typeof header === 'string' ? header : '')?.[1];
              setTimeout(() => {
                res.statusCode = ep.status;
                res.setHeader('content-type', 'application/json');
                res.end(JSON.stringify(ep.body));
                const request: ServerEvent = {
                  type: 'request',
                  method: req.method ?? 'GET',
                  status: ep.status,
                  duration_ms: Date.now() - started,
                };
                void report(path, traceId, [request, ...ep.events(path)]).then((result) =>
                  log.info(`[demo-backend] ${req.method} ${path} ${ep.status} -> ${result}`, {
                    timestamp: true,
                  }),
                );
              }, ep.delayMs);
            });
          }
        },
      },
    ],
    build: { outDir: 'dist', sourcemap: false },
  };
});
