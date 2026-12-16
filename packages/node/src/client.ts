import { eventId, traceFromHeaders, type Trace } from './trace.ts';
import type { EventContext, LogLevel, NodeOptions, WaitUntil, WireEvent } from './types.ts';

export const SDK_NAME = '@app/node';
export const SDK_VERSION = '0.0.0';

/** Mirrors the server's limits, so one oversized event never gets a whole batch rejected. */
export const MAX_QUEUE = 200;
const MAX_BATCH_BYTES = 240 * 1024;
const LEVELS: LogLevel[] = ['debug', 'info', 'warn', 'error'];
const TRACE_ID = /^[\da-f]{32}$/;

const cut = (s: string, max: number) => (s.length > max ? s.slice(0, max) : s);

/** Strips trailing slashes without a regex, so a long run of them cannot cause backtracking. */
function trimTrailingSlashes(s: string): string {
  let end = s.length;
  while (end > 0 && s[end - 1] === '/') end--;
  return s.slice(0, end);
}

function errorParts(err: unknown): { name: string; message: string; stack?: string } {
  if (err instanceof Error) {
    return {
      name: cut(err.name || 'Error', 100),
      message: cut(err.message || '(no message)', 2000),
      stack: err.stack ? cut(err.stack, 8000) : undefined,
    };
  }
  let message: string;
  try {
    message = typeof err === 'string' ? err : JSON.stringify(err);
  } catch {
    message = String(err);
  }
  return { name: 'Error', message: cut(message || '(no message)', 2000) };
}

function pathOf(url: string): string {
  try {
    return new URL(url, 'http://x').pathname;
  } catch {
    return '/';
  }
}

/** A handler that takes a Request (route handlers, Workers `fetch`, edge functions). */
export type RequestHandler<A extends unknown[]> = (
  req: Request,
  ...rest: A
) => Response | Promise<Response>;

export interface WrapOptions {
  /** Keeps the function alive while the events are sent, e.g. Next.js `after` or Vercel `waitUntil`. */
  waitUntil?: WaitUntil;
}

/**
 * Collects backend events for one process and sends them in one request at the end of each request.
 * No timers: on serverless platforms the process may be frozen as soon as the response is sent.
 */
export class NodeClient {
  private queue: WireEvent[] = [];
  private sending: Promise<boolean> | null = null;
  private readonly opts: Required<Omit<NodeOptions, 'environment' | 'release' | 'onError'>> &
    Pick<NodeOptions, 'environment' | 'release' | 'onError'>;

  constructor(options: NodeOptions) {
    this.opts = {
      sampleRate: 1,
      minLogLevel: 'info',
      flushTimeoutMs: 2000,
      enabled: true,
      fetch: (...args) => globalThis.fetch(...args),
      ...options,
      host: trimTrailingSlashes(options.host),
    };
  }

  /** Events waiting to be sent. */
  get pending(): number {
    return this.queue.length;
  }

  private push(e: WireEvent): void {
    if (!this.opts.enabled) return;
    if (this.queue.length >= MAX_QUEUE) this.queue.shift();
    this.queue.push(e);
  }

  private base(ctx: EventContext = {}) {
    return {
      id: eventId(),
      ts: Date.now(),
      ...(ctx.traceId && TRACE_ID.test(ctx.traceId) ? { trace_id: ctx.traceId } : {}),
      ...(ctx.requestId ? { request_id: cut(ctx.requestId, 64) } : {}),
      ...(ctx.route ? { route: cut(ctx.route, 512) } : {}),
    };
  }

  captureException(err: unknown, ctx?: EventContext): void {
    this.push({ ...this.base(ctx), type: 'error', ...errorParts(err) });
  }

  log(
    level: LogLevel,
    message: string,
    attrs: Record<string, unknown> = {},
    ctx?: EventContext,
  ): void {
    if (LEVELS.indexOf(level) < LEVELS.indexOf(this.opts.minLogLevel)) return;
    this.push({
      ...this.base(ctx),
      type: 'log',
      level,
      message: cut(String(message), 8000),
      attrs,
    });
  }

  recordRequest(
    r: { method: string; status: number; durationMs: number },
    ctx?: EventContext,
  ): void {
    const ok = r.status > 0 && r.status < 400;
    if (ok && Math.random() >= this.opts.sampleRate) return;
    this.push({
      ...this.base(ctx),
      type: 'request',
      method: cut(r.method.toUpperCase(), 12),
      status: Math.max(0, Math.min(999, Math.round(r.status))),
      duration_ms: Math.max(0, Math.min(3_600_000, r.durationMs)),
    });
  }

  /**
   * Sends everything queued. Resolves to false when something could not be sent; never rejects, and
   * never waits longer than `timeoutMs`.
   */
  flush(timeoutMs = this.opts.flushTimeoutMs): Promise<boolean> {
    if (this.queue.length === 0) return this.sending ?? Promise.resolve(true);
    const events = this.queue;
    this.queue = [];
    const previous = this.sending ?? Promise.resolve(true);
    const run = previous.then(async (prevOk) => {
      let ok = prevOk;
      for (const batch of this.split(events)) ok = (await this.send(batch, timeoutMs)) && ok;
      return ok;
    });
    this.sending = run;
    void run.then(() => {
      if (this.sending === run) this.sending = null;
    });
    return run;
  }

  /** Splits a queue into batches under the server's body cap. */
  private split(events: WireEvent[]): WireEvent[][] {
    const out: WireEvent[][] = [];
    let current: WireEvent[] = [];
    let bytes = 0;
    for (const e of events) {
      const size = JSON.stringify(e).length;
      if (size > MAX_BATCH_BYTES) continue;
      if (current.length > 0 && bytes + size > MAX_BATCH_BYTES) {
        out.push(current);
        current = [];
        bytes = 0;
      }
      current.push(e);
      bytes += size;
    }
    if (current.length > 0) out.push(current);
    return out;
  }

  private async send(events: WireEvent[], timeoutMs: number): Promise<boolean> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await this.opts.fetch(`${this.opts.host}/v1/server`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.opts.secretKey}`,
        },
        body: JSON.stringify({
          batch_id: eventId(),
          sent_at: Date.now(),
          sdk: { name: SDK_NAME, version: SDK_VERSION },
          ...(this.opts.environment ? { environment: cut(this.opts.environment, 64) } : {}),
          ...(this.opts.release ? { release: cut(this.opts.release, 64) } : {}),
          events,
        }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`ingest answered ${res.status}`);
      return true;
    } catch (err) {
      try {
        this.opts.onError?.(err);
      } catch {
        // a broken onError must not break the app either
      }
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Wraps a `(Request, ...) => Response` handler: records the request, captures a thrown error (and
   * rethrows it unchanged), then sends. With a `waitUntil` (from options, or a context argument that has
   * one, like Workers' `ctx`) the send happens after the response; otherwise the response waits for it,
   * at most `flushTimeoutMs`.
   */
  wrap<A extends unknown[]>(
    handler: RequestHandler<A>,
    options: WrapOptions = {},
  ): RequestHandler<A> {
    return async (req: Request, ...rest: A): Promise<Response> => {
      const started = Date.now();
      const trace: Trace = traceFromHeaders(req.headers);
      const ctx: EventContext = {
        traceId: trace.traceId,
        requestId: trace.requestId,
        route: pathOf(req.url),
      };
      let status = 500;
      try {
        const res = await handler(req, ...rest);
        status = res.status;
        return res;
      } catch (err) {
        this.captureException(err, ctx);
        throw err;
      } finally {
        this.recordRequest({ method: req.method, status, durationMs: Date.now() - started }, ctx);
        const waitUntil = options.waitUntil ?? findWaitUntil(rest);
        if (waitUntil) waitUntil(this.flush());
        else await this.flush();
      }
    };
  }
}

function findWaitUntil(args: unknown[]): WaitUntil | undefined {
  for (const a of args) {
    const w = (a as { waitUntil?: unknown } | null)?.waitUntil;
    if (typeof w === 'function') return w.bind(a) as WaitUntil;
  }
  return undefined;
}
