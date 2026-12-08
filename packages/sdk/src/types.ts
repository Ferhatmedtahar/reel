export interface InitOptions {
  /** Public project key, `pk_...`. It is safe to ship in page source. */
  key: string;
  /** Where the server runs, e.g. `https://analytics.example.com`. */
  host: string;
  /** Stay silent when the browser sends Do Not Track. Default true. */
  respectDoNotTrack?: boolean;
  /** Map a URL to a route, e.g. `/courses/42` to `/courses/:id`. The server normalizes ids by default. */
  routeResolver?: (url: string) => string;
  /** Log what the SDK does to the console. Default false. */
  debug?: boolean;
  /** Capture uncaught errors and unhandled promise rejections. Default true. */
  errors?: boolean;
  /** Also report `console.error` calls as errors. Default false. */
  captureConsole?: boolean;
  /**
   * Console output sent as logs, shown in the session timeline. Default `['error', 'warn']`; add `'info'`,
   * `'log'` or `'debug'` to send more, `false` for none. Emails, long numbers and keys are removed on the server.
   */
  console?: false | ('error' | 'warn' | 'info' | 'log' | 'debug')[];
  /** Capture clicks, rage and dead clicks, scrolling and mouse movement per page. Default true. */
  behavior?: boolean;
  /** Record fetch and XHR calls (method, path, status, duration; never headers or bodies). Default true. */
  network?: boolean;
  /**
   * Where `traceparent` and `x-request-id` may be added. Strings match the start of the URL.
   * Default: your own origin only. Third-party origins never get extra headers.
   */
  tracePropagationTargets?: (string | RegExp)[];
  /** Milliseconds between automatic sends. Default 5000. */
  flushIntervalMs?: number;
  /**
   * Session replay. On by default; `false` turns it off. Inputs are always masked. Mark text with
   * `data-pt-mask` and hide whole elements with `data-pt-block`.
   */
  replay?: false | ReplayOptions;
}

export interface ReplayOptions {
  /** Share of sessions to record, 0 to 1. Default 1. The choice is stable for a whole session. */
  sampleRate?: number;
  /** Stop recording a session after this many minutes. Default 60. */
  maxSessionMinutes?: number;
  /** Stop recording a session after this many bytes of events (before compression). Default 10 MB. */
  maxBytes?: number;
}

export type Props = Record<string, unknown>;

/** The wire format of one event. Mirrors `eventSchema` in @app/shared. */
export interface WireEvent {
  id: string;
  type:
    | 'pageview'
    | 'click'
    | 'rage_click'
    | 'dead_click'
    | 'custom'
    | 'identify'
    | 'error'
    | 'request'
    | 'interaction_summary'
    | 'log';
  ts: number;
  url: string;
  route?: string;
  props: Props;
}

/** Who an event belongs to. A batch only ever holds events of one context. */
export interface Context {
  session_id: string;
  anon_id: string;
  user_id: string | null;
}

export interface Batch extends Context {
  batch_id: string;
  sent_at: number;
  sdk: { name: string; version: string };
  viewport?: { w: number; h: number };
  events: WireEvent[];
}
