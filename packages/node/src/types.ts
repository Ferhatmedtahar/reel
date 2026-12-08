export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface NodeOptions {
  /** The project's secret key, `sk_...`. Keep it in a server environment variable, never in browser code. */
  secretKey: string;
  /** Where the server runs, e.g. `https://analytics.example.com`. */
  host: string;
  /** e.g. `production`, `preview`. */
  environment?: string;
  /** e.g. a git sha. */
  release?: string;
  /** Share of successful requests to report, 0 to 1. Default 1. Errors, failed requests and logs are always sent. */
  sampleRate?: number;
  /** Lowest log level to send. Default `info`. */
  minLogLevel?: LogLevel;
  /** How long a flush may wait for the server. Default 2000 ms. */
  flushTimeoutMs?: number;
  /** Turn the SDK off, e.g. in tests. Default true. */
  enabled?: boolean;
  /** A custom fetch (tests, proxies). Default `globalThis.fetch`. */
  fetch?: typeof fetch;
  /** Called when a send fails. The SDK never throws into your code. */
  onError?: (err: unknown) => void;
}

/** What links an event to a request and, through the trace id, to the browser session. */
export interface EventContext {
  traceId?: string;
  requestId?: string;
  route?: string;
}

/** The wire format of one event. Mirrors `serverEventSchema` in @app/shared. */
export type WireEvent = {
  id: string;
  ts: number;
  trace_id?: string;
  request_id?: string;
  route?: string;
} & (
  | { type: 'error'; name: string; message: string; stack?: string }
  | { type: 'request'; method: string; status: number; duration_ms: number }
  | { type: 'log'; level: LogLevel; message: string; attrs: Record<string, unknown> }
);

/** The platform hook that keeps a function alive after it responded (Vercel, Workers, Next.js `after`). */
export type WaitUntil = (promise: Promise<unknown>) => void;
