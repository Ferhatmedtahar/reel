import { uuid } from './ids.ts';
import type { Batch, Context, WireEvent } from './types.ts';

const MAX_QUEUE = 1000;
const MAX_BATCH = 50;
const MAX_ATTEMPTS = 7;
const GZIP_OVER_BYTES = 1024;
/** Browsers cap keepalive bodies at 64 KB in total. */
const KEEPALIVE_MAX_BYTES = 60_000;

export interface TransportOptions {
  endpoint: string;
  key: string;
  flushIntervalMs: number;
  sdk: { name: string; version: string };
  viewport: () => { w: number; h: number } | undefined;
  log: (...args: unknown[]) => void;
}

interface Queued {
  ctx: Context;
  event: WireEvent;
}

type Outcome = { kind: 'ok' } | { kind: 'drop' } | { kind: 'retry'; afterMs: number };

const sameContext = (a: Context, b: Context) =>
  a.session_id === b.session_id && a.anon_id === b.anon_id && a.user_id === b.user_id;

async function gzip(text: string): Promise<Blob> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(stream).blob();
}

/**
 * Batches events and sends them: every few seconds or 50 events, gzip when the browser can, keepalive
 * fetch and sendBeacon when the page is leaving, exponential backoff on failure. The queue holds at
 * most 1000 events and drops the oldest. A failed batch keeps its batch_id so retries are idempotent.
 */
export class Transport {
  private queue: Queued[] = [];
  private pending: { batch: Batch; attempts: number } | null = null;
  private busy = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private dueAt = Infinity;
  private stopped = false;
  /** After a failed send, nothing is retried before this time (backoff must hold even as new events arrive). */
  private blockedUntil = 0;

  constructor(private readonly opts: TransportOptions) {}

  enqueue(event: WireEvent, ctx: Context, sendSoonMs?: number): void {
    if (this.stopped) return;
    if (this.queue.length >= MAX_QUEUE) this.queue.shift();
    this.queue.push({ ctx, event });
    if (this.queue.length >= MAX_BATCH) this.schedule(0);
    else this.schedule(sendSoonMs ?? this.opts.flushIntervalMs);
  }

  /** Send everything queued now. Resolves when the queue is empty or a send failed (it retries later). */
  async flush(): Promise<void> {
    if (this.busy || this.stopped) return;
    this.busy = true;
    try {
      while (!this.stopped) {
        let entry = this.pending;
        if (!entry) {
          const batch = this.nextBatch();
          if (!batch) break;
          entry = this.pending = { batch, attempts: 0 };
        }
        const outcome = await this.post(entry.batch);
        // clear() or flushOnLeave() ran while we were waiting (opt out, page leave): this batch is gone.
        if (this.pending !== entry) continue;
        if (outcome.kind === 'retry') {
          entry.attempts += 1;
          if (entry.attempts < MAX_ATTEMPTS) {
            const backoff = Math.min(60_000, 1000 * 2 ** entry.attempts);
            const wait = Math.max(outcome.afterMs, backoff * (0.75 + Math.random() * 0.5));
            this.blockedUntil = Date.now() + wait;
            this.schedule(wait);
            return;
          }
          this.opts.log('giving up on a batch after', MAX_ATTEMPTS, 'attempts');
        }
        this.pending = null;
        this.blockedUntil = 0;
      }
    } finally {
      this.busy = false;
    }
    if (this.queue.length > 0) this.schedule(this.opts.flushIntervalMs);
  }

  /** For page leave: hand everything to the browser, which keeps sending after the page is gone. */
  flushOnLeave(): void {
    if (this.stopped) return;
    const batches: Batch[] = [];
    if (this.pending) batches.push(this.pending.batch);
    this.pending = null;
    for (let b = this.nextBatch(); b; b = this.nextBatch()) batches.push(b);
    for (const batch of batches) this.sendBeaconOrKeepalive(batch);
  }

  /** Forget everything queued (opt out). */
  clear(): void {
    this.queue = [];
    this.pending = null;
    this.blockedUntil = 0;
    clearTimeout(this.timer);
    this.dueAt = Infinity;
  }

  stop(): void {
    this.stopped = true;
    this.clear();
  }

  get size(): number {
    return this.queue.length + (this.pending ? this.pending.batch.events.length : 0);
  }

  private schedule(ms: number): void {
    const at = Math.max(Date.now() + ms, this.blockedUntil);
    if (at >= this.dueAt) return;
    clearTimeout(this.timer);
    this.dueAt = at;
    this.timer = setTimeout(() => {
      this.dueAt = Infinity;
      void this.flush();
    }, at - Date.now());
  }

  private nextBatch(): Batch | null {
    const head = this.queue[0];
    if (!head) return null;
    let n = 0;
    while (n < MAX_BATCH && this.queue[n] && sameContext(this.queue[n]!.ctx, head.ctx)) n += 1;
    const taken = this.queue.splice(0, n);
    return {
      batch_id: uuid(),
      sent_at: Date.now(),
      sdk: this.opts.sdk,
      ...head.ctx,
      viewport: this.opts.viewport(),
      events: taken.map((q) => q.event),
    };
  }

  private async post(batch: Batch): Promise<Outcome> {
    try {
      const json = JSON.stringify({ ...batch, sent_at: Date.now() });
      const headers: Record<string, string> = {
        'content-type': 'application/json',
        'x-project-key': this.opts.key,
      };
      let body: BodyInit = json;
      if (json.length > GZIP_OVER_BYTES && typeof CompressionStream !== 'undefined') {
        try {
          body = await gzip(json);
          headers['content-encoding'] = 'gzip';
        } catch {
          body = json;
        }
      }
      const res = await globalThis.fetch(this.opts.endpoint, {
        method: 'POST',
        headers,
        body,
        keepalive: json.length < KEEPALIVE_MAX_BYTES,
        credentials: 'omit',
        mode: 'cors',
      });
      if (res.ok) return { kind: 'ok' };
      if (res.status === 429 || res.status === 408 || res.status >= 500) {
        const seconds = Number(res.headers.get('retry-after'));
        return { kind: 'retry', afterMs: Number.isFinite(seconds) ? seconds * 1000 : 0 };
      }
      this.opts.log('batch rejected with', res.status);
      return { kind: 'drop' }; // 4xx: retrying the same bytes will not help
    } catch (e) {
      this.opts.log('send failed, will retry', e);
      return { kind: 'retry', afterMs: 0 };
    }
  }

  private sendBeaconOrKeepalive(batch: Batch): void {
    const json = JSON.stringify({ ...batch, sent_at: Date.now() });
    try {
      // sendBeacon cannot set headers, so the key travels in the query string. text/plain keeps the
      // request "simple" (no CORS preflight); the server reads the body as JSON whatever the type.
      const url = `${this.opts.endpoint}?key=${encodeURIComponent(this.opts.key)}`;
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.sendBeacon === 'function' &&
        navigator.sendBeacon(url, new Blob([json], { type: 'text/plain' }))
      ) {
        return;
      }
    } catch {
      // fall through to fetch
    }
    if (json.length < KEEPALIVE_MAX_BYTES) {
      globalThis
        .fetch(this.opts.endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-project-key': this.opts.key },
          body: json,
          keepalive: true,
          credentials: 'omit',
          mode: 'cors',
        })
        .catch(() => {});
    }
  }
}
