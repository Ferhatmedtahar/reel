import { uuid } from './ids.ts';

export interface ErrorInfo {
  name: string;
  message: string;
  stack: string;
  source: 'window.onerror' | 'unhandledrejection' | 'console';
}

export interface RequestInfo {
  method: string;
  /** Absolute URL of the request. The caller strips query values before it leaves the browser. */
  target: string;
  /** 0 means the request never got an answer (network error, CORS block, abort). */
  status: number;
  durationMs: number;
  /** Only set when we added tracing headers to this request. */
  requestId?: string;
  traceId?: string;
  /** Raw headers and bodies, only when the project asked for them. The caller cleans them. */
  detail?: RequestDetail;
}

export interface RequestDetail {
  reqHeaders?: Record<string, string>;
  resHeaders?: Record<string, string>;
  reqBody?: string;
  resBody?: string;
}

/** What the project wants captured about each request. */
export interface CaptureWanted {
  headers: boolean;
  request: boolean;
  response: boolean;
}

const READ_LIMIT = 16 * 1024;
const TEXTUAL = /json|text\/|xml|x-www-form-urlencoded|graphql/i;

function headerRecord(h: HeadersInit | Headers | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    new Headers(h).forEach((v, k) => {
      out[k] = v;
    });
  } catch {
    // unreadable headers are simply not captured
  }
  return out;
}

/** Only text bodies are kept; streams, files and binary data are not read. */
function bodyText(body: unknown): string | undefined {
  if (typeof body === 'string') return body;
  if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams)
    return String(body);
  return undefined;
}

/** Reads at most READ_LIMIT characters of a cloned response, then lets go of the rest of the stream. */
async function readCapped(res: Response): Promise<string | undefined> {
  const type = res.headers.get('content-type') ?? '';
  if (!TEXTUAL.test(type) || /event-stream/i.test(type) || !res.body) return undefined;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  try {
    while (text.length < READ_LIMIT) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
  return text.slice(0, READ_LIMIT);
}

const noop = () => {};

const hex = (bytes: number): string => {
  const a = new Uint8Array(bytes);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(a);
  else for (let i = 0; i < bytes; i++) a[i] = Math.floor(Math.random() * 256);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
};

const text = (v: unknown): string => {
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
};

/** First argument of every line the SDK itself prints. */
export const SDK_LOG_TAG = '[app]';

export type ConsoleMethod = 'error' | 'warn' | 'info' | 'log' | 'debug';

/**
 * Console output as `log` events. Wraps only the given methods, restores them on stop, and ignores calls
 * made while reporting (the SDK's own debug output must not feed itself).
 */
export function watchConsole(
  methods: ConsoleMethod[],
  report: (level: 'error' | 'warn' | 'info' | 'debug', message: string) => void,
): () => void {
  const c = globalThis.console as unknown as Record<ConsoleMethod, (...a: unknown[]) => void>;
  if (!c) return noop;
  let busy = false;
  const undo: (() => void)[] = [];
  for (const m of methods) {
    const original = c[m];
    if (typeof original !== 'function') continue;
    const wrapped = function (this: unknown, ...args: unknown[]) {
      // The SDK's own debug output starts with its tag; it must never be reported as the app's.
      if (!busy && args[0] !== SDK_LOG_TAG) {
        busy = true;
        try {
          report(m === 'log' ? 'info' : m, args.map(text).join(' ').slice(0, 1024));
        } catch {
          // never throw into the host app
        } finally {
          busy = false;
        }
      }
      return original.apply(this, args);
    };
    c[m] = wrapped;
    undo.push(() => {
      if (c[m] === wrapped) c[m] = original;
    });
  }
  return () => undo.forEach((u) => u());
}

/** Uncaught errors, unhandled promise rejections and (optionally) `console.error`. */
export function watchErrors(report: (e: ErrorInfo) => void, includeConsole: boolean): () => void {
  const g = globalThis;
  const onError = (ev: Event) => {
    const e = ev as ErrorEvent;
    // Failed <img>/<script> loads also fire "error" but have no message: not an application error.
    if (!e.message && !e.error) return;
    if (!e.error && e.message === 'Script error.') return; // cross-origin script, nothing to learn
    const err = e.error as Error | undefined;
    report({
      name: err?.name ?? 'Error',
      message: err?.message ?? e.message,
      stack: err?.stack ?? `at ${e.filename}:${e.lineno}:${e.colno}`,
      source: 'window.onerror',
    });
  };
  const onRejection = (ev: Event) => {
    const reason = (ev as PromiseRejectionEvent).reason as unknown;
    if (reason instanceof Error) {
      report({
        name: reason.name,
        message: reason.message,
        stack: reason.stack ?? '',
        source: 'unhandledrejection',
      });
    } else {
      report({
        name: 'UnhandledRejection',
        message: text(reason),
        stack: '',
        source: 'unhandledrejection',
      });
    }
  };
  g.addEventListener('error', onError);
  g.addEventListener('unhandledrejection', onRejection);

  let restoreConsole = noop;
  if (includeConsole && g.console) {
    const original = g.console.error;
    const wrapped = function (this: Console, ...args: unknown[]) {
      try {
        report({
          name: 'ConsoleError',
          message: args.map(text).join(' '),
          stack: new Error().stack ?? '',
          source: 'console',
        });
      } catch {
        // never throw into the host app
      }
      return original.apply(this, args);
    };
    g.console.error = wrapped;
    restoreConsole = () => {
      if (g.console.error === wrapped) g.console.error = original;
    };
  }
  return () => {
    g.removeEventListener('error', onError);
    g.removeEventListener('unhandledrejection', onRejection);
    restoreConsole();
  };
}

interface NetworkOptions {
  /** True for URLs the SDK must not touch (its own ingest endpoint). */
  ignore: (url: string) => boolean;
  /** True when tracing headers may be added. Never add headers to third-party origins. */
  propagate: (url: string) => boolean;
  onRequest: (r: RequestInfo) => void;
  /** Asked for every request, so a settings change applies at once. Omitted means nothing extra is read. */
  capture?: () => CaptureWanted;
  /** A request has just started (used to tell a dead click from one that did something). */
  onStart?: () => void;
}

const NOTHING: CaptureWanted = { headers: false, request: false, response: false };
function wanted(o: NetworkOptions): CaptureWanted {
  try {
    return o.capture?.() ?? NOTHING;
  } catch {
    return NOTHING;
  }
}

function tracing(): { requestId: string; traceId: string; traceparent: string } {
  const traceId = hex(16);
  return { requestId: uuid(), traceId, traceparent: `00-${traceId}-${hex(8)}-01` };
}

/** Wraps fetch and XMLHttpRequest: method, path, status, duration. Never headers or bodies. */
export function watchNetwork(o: NetworkOptions): () => void {
  const g = globalThis;
  const undo: (() => void)[] = [];

  const absolute = (raw: string): string | null => {
    try {
      return new URL(raw, g.location.href).href;
    } catch {
      return null;
    }
  };

  if (typeof g.fetch === 'function') {
    const original = g.fetch;
    const wrapped = function (
      this: unknown,
      input: Parameters<typeof fetch>[0],
      init?: RequestInit,
    ) {
      let url: string | null = null;
      try {
        url = absolute(
          typeof input === 'string' || input instanceof URL ? String(input) : input.url,
        );
      } catch {
        url = null;
      }
      if (!url || o.ignore(url)) return original.call(g, input, init);
      o.onStart?.();

      let nextInit = init;
      let trace: ReturnType<typeof tracing> | undefined;
      try {
        if (o.propagate(url)) {
          trace = tracing();
          const headers = new Headers(
            init?.headers ??
              (typeof Request !== 'undefined' && input instanceof Request
                ? input.headers
                : undefined),
          );
          if (!headers.has('x-request-id')) headers.set('x-request-id', trace.requestId);
          if (!headers.has('traceparent')) headers.set('traceparent', trace.traceparent);
          nextInit = { ...init, headers };
        }
      } catch {
        trace = undefined;
        nextInit = init;
      }

      const method = (
        init?.method ?? (input instanceof Request ? input.method : 'GET')
      ).toUpperCase();
      const started = performance.now();
      const want = wanted(o);
      const detail: RequestDetail = {};
      try {
        if (want.headers) {
          detail.reqHeaders = headerRecord(
            (nextInit?.headers as HeadersInit | undefined) ??
              (typeof Request !== 'undefined' && input instanceof Request
                ? input.headers
                : undefined),
          );
        }
        if (want.request) detail.reqBody = bodyText(init?.body);
      } catch {
        // capturing is best effort
      }
      const done = (status: number) => {
        try {
          o.onRequest({
            method,
            target: url!,
            status,
            durationMs: Math.round(performance.now() - started),
            requestId: trace?.requestId,
            traceId: trace?.traceId,
            detail,
          });
        } catch {
          // never throw into the host app
        }
      };
      const promise = original.call(g, input, nextInit);
      // A separate branch: the caller still gets the original promise, rejection and all.
      promise.then(
        async (res) => {
          try {
            if (want.headers) detail.resHeaders = headerRecord(res.headers);
            if (want.response) detail.resBody = await readCapped(res.clone());
          } catch {
            // the caller already has the response; a failed read only means no body is captured
          }
          done(res.status);
        },
        () => done(0),
      );
      return promise;
    };
    g.fetch = wrapped as typeof fetch;
    undo.push(() => {
      if (g.fetch === wrapped) g.fetch = original;
    });
  }

  if (typeof g.XMLHttpRequest === 'function') {
    const proto = g.XMLHttpRequest.prototype;
    const { open, send, setRequestHeader } = proto;
    const sentHeaders = new WeakMap<XMLHttpRequest, Record<string, string>>();
    const meta = new WeakMap<XMLHttpRequest, { method: string; url: string }>();
    proto.open = function (this: XMLHttpRequest, ...args: unknown[]) {
      try {
        const url = absolute(String(args[1]));
        if (url) meta.set(this, { method: String(args[0]).toUpperCase(), url });
      } catch {
        // fall through to the real open
      }
      return Reflect.apply(open, this, args);
    } as typeof proto.open;
    proto.setRequestHeader = function (this: XMLHttpRequest, name: string, value: string) {
      try {
        const h = sentHeaders.get(this) ?? {};
        h[String(name)] = String(value);
        sentHeaders.set(this, h);
      } catch {
        // capturing is best effort
      }
      return Reflect.apply(setRequestHeader, this, [name, value]);
    } as typeof proto.setRequestHeader;
    proto.send = function (this: XMLHttpRequest, ...args: unknown[]) {
      const m = meta.get(this);
      if (m && !o.ignore(m.url)) {
        o.onStart?.();
        try {
          let trace: ReturnType<typeof tracing> | undefined;
          if (o.propagate(m.url)) {
            trace = tracing();
            this.setRequestHeader('x-request-id', trace.requestId);
            this.setRequestHeader('traceparent', trace.traceparent);
          }
          const started = performance.now();
          const want = wanted(o);
          const detail: RequestDetail = {};
          if (want.request) detail.reqBody = bodyText(args[0]);
          if (want.headers) detail.reqHeaders = { ...sentHeaders.get(this) };
          this.addEventListener('loadend', () => {
            try {
              if (want.headers) {
                detail.resHeaders = {};
                for (const line of this.getAllResponseHeaders().trim().split(/\r?\n/)) {
                  const i = line.indexOf(':');
                  if (i > 0) detail.resHeaders[line.slice(0, i).trim()] = line.slice(i + 1).trim();
                }
              }
              if (
                want.response &&
                (this.responseType === '' || this.responseType === 'text') &&
                TEXTUAL.test(this.getResponseHeader('content-type') ?? '')
              ) {
                detail.resBody = this.responseText.slice(0, READ_LIMIT);
              }
              o.onRequest({
                method: m.method,
                target: m.url,
                status: this.status,
                durationMs: Math.round(performance.now() - started),
                requestId: trace?.requestId,
                traceId: trace?.traceId,
                detail,
              });
            } catch {
              // never throw into the host app
            }
          });
        } catch {
          // tracing is best effort; the request itself must still go out
        }
      }
      return Reflect.apply(send, this, args);
    } as typeof proto.send;
    undo.push(() => {
      proto.open = open;
      proto.send = send;
      proto.setRequestHeader = setRequestHeader;
    });
  }

  return () => {
    for (const u of undo) u();
  };
}
