import { record } from '@rrweb/record';
import { uuid } from './ids.ts';
import type { Context } from './types.ts';

/** Matches the server's SDK-facing limits (REPLAY_* in @app/shared). */
const FLUSH_MS = 5000;
const FIRST_FLUSH_MS = 1000;
const MAX_CHUNK_EVENTS = 1000;
const MAX_CHUNK_BYTES = 500_000;
const GZIP_OVER_BYTES = 1024;
const KEEPALIVE_MAX_BYTES = 60_000;
const MAX_ATTEMPTS = 6;
const CHECKOUT_MS = 60_000;

/**
 * Privacy, enforced while recording so private text never leaves the browser (brief section 15):
 * every input value is masked, passwords and `autocomplete="cc-*"` fields are always masked, elements with
 * `data-pt-mask` have their text masked, and elements with `data-pt-block` are not recorded at all.
 */
export const MASK_SELECTOR = '[data-pt-mask], [autocomplete^="cc-"]';
export const BLOCK_SELECTOR = '[data-pt-block]';
/** Payment card fields are never recorded, whatever the project's masking settings say. */
export const CARD_FIELD_SELECTOR = 'input[autocomplete^="cc-"]';

/**
 * Browser extensions (autofill, job tools, password managers, grammar checkers) inject their own panels into the
 * page. They are not the site's UI, so they must not appear in replays or leak into recordings. Two rules:
 *  - an undefined custom element at the top level of <html> or <body>. Extensions run in an isolated world with
 *    their own custom element registry, so from the page they are never "defined". The site's own components are.
 *  - an iframe that loads an extension page (`chrome-extension://`, `moz-extension://`, `safari-web-extension://`).
 * Blocked nodes are recorded as an empty placeholder, so the page layout still replays the same.
 */
export const EXTENSION_SELECTOR = [
  'html > :not(:defined)',
  'body > :not(:defined)',
  'iframe[src^="chrome-extension://"]',
  'iframe[src^="moz-extension://"]',
  'iframe[src^="safari-web-extension://"]',
].join(', ');

export interface ReplayDeps {
  endpoint: string;
  key: string;
  /** The live session, or null once it has expired. Reading it must not extend the session. */
  context(): Context | null;
  /** Sends queued events first, so the server knows the session before its first recording chunk. */
  flushEvents(): Promise<void>;
  /** Next chunk number of a session. */
  nextSeq(sessionId: string): number;
  maxSessionMinutes: number;
  maxBytes: number;
  /** Nothing is uploaded until the session has lasted this long. A shorter visit is dropped. */
  minDurationMs: number;
  canvas: { enabled: boolean; fps: number };
  privacy: {
    maskAllInputs: boolean;
    maskAllText: boolean;
    maskSelectors: string[];
    blockSelectors: string[];
  };
  log(...args: unknown[]): void;
}

export interface ReplayHandle {
  stop(): void;
  /** Sends what is buffered now (tests, page leave). */
  flush(): Promise<void>;
}

interface Chunk {
  body: {
    batch_id: string;
    seq: number;
    session_id: string;
    anon_id: string;
    user_id: string | null;
  };
  events: object[];
}

type RecordFn = typeof record;

type Outcome = { kind: 'ok' } | { kind: 'drop' } | { kind: 'retry'; afterMs: number };

async function gzip(text: string): Promise<Blob> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(stream).blob();
}

/**
 * Records the page with rrweb and ships it in chunks to `/v1/r`. Loaded lazily, only for sampled sessions.
 * `recordFn` is injectable so tests do not need a real rrweb.
 */
export function startReplay(deps: ReplayDeps, recordFn: RecordFn = record): ReplayHandle {
  let stopped = false;
  let events: object[] = [];
  let bufferBytes = 0;
  let totalBytes = 0;
  let current: Context | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const queue: Chunk[] = [];
  let sending = false;
  let announced = new Set<string>();
  /** Limits are per session: a new session on a long-open page starts a new budget. */
  let startedAt = Date.now();
  let stopRecording: (() => void) | undefined;

  const schedule = (ms: number) => {
    if (timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      void flush();
    }, ms);
  };

  const takeBuffer = () => {
    if (!current || events.length === 0) {
      events = [];
      bufferBytes = 0;
      return;
    }
    queue.push({
      body: {
        batch_id: uuid(),
        seq: deps.nextSeq(current.session_id),
        session_id: current.session_id,
        anon_id: current.anon_id,
        user_id: current.user_id,
      },
      events,
    });
    events = [];
    bufferBytes = 0;
  };

  async function post(chunk: Chunk, leaving: boolean): Promise<Outcome> {
    try {
      const json = JSON.stringify({ ...chunk.body, sent_at: Date.now(), events: chunk.events });
      const headers: Record<string, string> = {
        'content-type': 'application/json',
        'x-project-key': deps.key,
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
      const res = await globalThis.fetch(deps.endpoint, {
        method: 'POST',
        headers,
        body,
        keepalive: leaving && json.length < KEEPALIVE_MAX_BYTES,
        credentials: 'omit',
        mode: 'cors',
      });
      if (res.ok) return { kind: 'ok' };
      // 404 = the session's events have not arrived yet; 413 = size limit, retrying cannot help.
      if (res.status === 404 || res.status === 429 || res.status === 408 || res.status >= 500) {
        const seconds = Number(res.headers.get('retry-after'));
        return { kind: 'retry', afterMs: Number.isFinite(seconds) ? seconds * 1000 : 0 };
      }
      deps.log('replay chunk rejected with', res.status);
      return { kind: 'drop' };
    } catch (e) {
      deps.log('replay send failed, will retry', e);
      return { kind: 'retry', afterMs: 0 };
    }
  }

  async function drain(leaving: boolean): Promise<void> {
    if (sending) return;
    sending = true;
    try {
      while (queue.length > 0) {
        const chunk = queue[0]!;
        if (!announced.has(chunk.body.session_id)) {
          await deps.flushEvents();
          announced.add(chunk.body.session_id);
        }
        let attempts = 0;
        for (;;) {
          const outcome = await post(chunk, leaving);
          if (outcome.kind !== 'retry') break;
          attempts += 1;
          if (attempts >= MAX_ATTEMPTS || stopped) {
            deps.log('giving up on a replay chunk');
            break;
          }
          const wait = Math.max(outcome.afterMs, Math.min(30_000, 1000 * 2 ** attempts));
          await new Promise((r) => setTimeout(r, wait));
        }
        queue.shift();
      }
    } finally {
      sending = false;
    }
  }

  async function flush(leaving = false): Promise<void> {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    // A visit shorter than the minimum is never uploaded: keep buffering, and drop the buffer if the page ends.
    const wait = deps.minDurationMs - (Date.now() - startedAt);
    if (wait > 0 && !stopped) {
      schedule(wait);
      return;
    }
    if (wait > 0) {
      events = [];
      bufferBytes = 0;
      return;
    }
    takeBuffer();
    await drain(leaving);
  }

  const stop = () => {
    if (stopped) return;
    stopped = true;
    stopRecording?.();
    document.removeEventListener('visibilitychange', onHidden);
    void flush(true);
  };

  const onHidden = () => {
    if (document.visibilityState === 'hidden') void flush(true);
  };

  const stopFn = recordFn({
    emit(event, isCheckout) {
      if (stopped) return;
      const ctx = deps.context();
      // The session expired (30 minutes idle): nothing is recorded into a dead session.
      if (!ctx) return;
      if (current && ctx.session_id !== current.session_id) {
        // A new session began. Close the old recording and start the new one with a fresh snapshot.
        takeBuffer();
        current = ctx;
        startedAt = Date.now();
        totalBytes = 0;
        recordFn.takeFullSnapshot?.(true);
        return;
      }
      current = ctx;
      const size = JSON.stringify(event).length;
      totalBytes += size;
      if (totalBytes > deps.maxBytes || Date.now() - startedAt > deps.maxSessionMinutes * 60_000) {
        deps.log('replay limit reached, recording stopped');
        stop();
        return;
      }
      events.push(event);
      bufferBytes += size;
      if (events.length >= MAX_CHUNK_EVENTS || bufferBytes >= MAX_CHUNK_BYTES) void flush();
      else schedule(announced.has(ctx.session_id) ? FLUSH_MS : FIRST_FLUSH_MS);
      void isCheckout;
    },
    checkoutEveryNms: CHECKOUT_MS,
    sampling: {
      mousemove: 50,
      scroll: 150,
      input: 'last',
      ...(deps.canvas.enabled ? { canvas: deps.canvas.fps } : {}),
    },
    maskAllInputs: deps.privacy.maskAllInputs,
    maskInputOptions: { password: true },
    // Everything below only adds masking or blocking. Card fields and passwords are covered either way:
    // passwords by `maskInputOptions`, card fields by being blocked when inputs are not masked wholesale.
    maskTextSelector: deps.privacy.maskAllText
      ? '*'
      : [MASK_SELECTOR, ...deps.privacy.maskSelectors].join(', '),
    blockSelector: [
      BLOCK_SELECTOR,
      EXTENSION_SELECTOR,
      CARD_FIELD_SELECTOR,
      ...deps.privacy.blockSelectors,
    ].join(', '),
    recordCrossOriginIframes: false,
    recordCanvas: deps.canvas.enabled,
    dataURLOptions: { type: 'image/webp', quality: 0.6 },
  });
  stopRecording = stopFn ?? undefined;
  document.addEventListener('visibilitychange', onHidden);
  announced = new Set();
  return { stop, flush: () => flush(false) };
}
