import { SUMMARY_MAX_PROPS_BYTES } from '@app/shared/grid';
import { sanitizeUrl } from '@app/shared/route';
import {
  SDK_LOG_TAG,
  watchConsole,
  watchErrors,
  watchNetwork,
  type ErrorInfo,
  type RequestInfo,
} from './capture.ts';
import { watchNavigation } from './history.ts';
import { uuid } from './ids.ts';
import { Interactions } from './interactions.ts';
import {
  cachedConfig,
  CONFIG_KEY,
  fetchConfig,
  matchesUrl,
  type RecordingConfig,
} from './remote.ts';
import { createSessionManager } from './session.ts';
import { createStore, type Store } from './storage.ts';
import { Transport } from './transport.ts';
import type { ReplayDeps, ReplayHandle } from './replay.ts';
import type { Context, InitOptions, Props, WireEvent } from './types.ts';

/** What the lazily loaded recorder exports. */
export interface ReplayModule {
  startReplay(deps: ReplayDeps): ReplayHandle;
}
export type ReplayLoader = () => Promise<ReplayModule>;

export const SDK_NAME = '@app/web';
export const SDK_VERSION = '0.0.0';

const ANON = '_app_anon';
const USER = '_app_uid';
const OPT_OUT = '_app_optout';
const REPLAY_SEQ = '_app_rseq';
/** The session that an event or URL trigger has already started recording. */
const ARMED = '_app_arm';
/** The first event of a page load goes out fast so a visit shows up in the dashboard within seconds. */
const FIRST_SEND_MS = 1000;
const MAX_PROPS_BYTES = 8 * 1024;
const BODY_MAX = 4096;
const CREDENTIAL_HEADER = /auth|cookie|token|secret|key|session|pass/i;

function safeHeaders(h: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h).slice(0, 30)) {
    out[k.toLowerCase()] = CREDENTIAL_HEADER.test(k) ? '[redacted]' : String(v).slice(0, 200);
  }
  return out;
}

/** A request may carry captured headers and bodies. */
const REQUEST_MAX_PROPS_BYTES = 32 * 1024;
const MAX_TEXT = 1000;
const MAX_STACK = 4000;
/** A render loop that throws must not bury the server: at most this many errors a minute. */
const ERRORS_PER_MINUTE = 20;
/** Console output is chattier than errors; a loop logging every frame must not flood the queue. */
const LOGS_PER_MINUTE = 60;
/** A request that failed this recently is the likely cause of an error (brief section 12). */
const FAILED_REQUEST_LINK_MS = 2000;

const doNotTrack = (): boolean => {
  const nav = globalThis.navigator as Navigator & { msDoNotTrack?: string };
  const win = globalThis as { doNotTrack?: string };
  return nav?.doNotTrack === '1' || win.doNotTrack === '1' || nav?.msDoNotTrack === '1';
};

/** A stable number in [0, 1) derived from a session id (its first 8 hex digits). */
function sampleValue(id: string): number {
  const n = parseInt(id.replace(/-/g, '').slice(0, 8), 16);
  return Number.isFinite(n) ? n / 0x100000000 : 0;
}

/** One SDK instance. `index.ts` owns the single shared instance; tests make their own. */
export class Client {
  private readonly store: Store = createStore();
  private readonly session = createSessionManager(this.store);
  private readonly transport: Transport;
  private anonId: string;
  private userId: string | null;
  /** False after optOut() or when Do Not Track is respected. Nothing is stored or sent. */
  private active: boolean;
  private stopNavigation: (() => void) | null = null;
  private lastUrl = '';
  /** Sanitized URL of the page being viewed, so its time-on-page is filed under it even after navigation. */
  private pageHref = '';
  private pageStart = 0;
  private leaveSent = false;
  private firstEventSent = false;
  private errorBudget = { windowStart: 0, used: 0 };
  private logBudget = { windowStart: 0, used: 0 };
  private lastFailedRequest: { id: string; at: number } | null = null;
  private readonly cleanups: (() => void)[] = [];
  private interactions: Interactions | null = null;
  private replay: ReplayHandle | null = null;
  private replayStarting = false;
  /** Dashboard settings: the cached copy at first, replaced by the fresh one once it arrives. */
  private remote!: RecordingConfig;
  private remoteLoaded = false;

  constructor(
    private readonly opts: InitOptions,
    private readonly loadReplay?: ReplayLoader,
  ) {
    const respectDnt = opts.respectDoNotTrack ?? true;
    this.active = !(respectDnt && doNotTrack()) && this.store.get(OPT_OUT) !== '1';
    this.remote = cachedConfig(this.store);
    this.anonId = this.store.get(ANON) ?? '';
    this.userId = this.store.get(USER);
    this.transport = new Transport({
      endpoint: `${opts.host.replace(/\/+$/, '')}/v1/e`,
      key: opts.key,
      flushIntervalMs: opts.flushIntervalMs ?? 5000,
      sdk: { name: SDK_NAME, version: SDK_VERSION },
      viewport: () =>
        globalThis.innerWidth
          ? { w: Math.round(globalThis.innerWidth), h: Math.round(globalThis.innerHeight) }
          : undefined,
      log: (...a) => this.log(...a),
    });
  }

  start(): void {
    if (!this.active) {
      this.log('inactive (Do Not Track or opted out)');
      return;
    }
    this.ensureAnon();
    this.stopNavigation = watchNavigation(() => this.onNavigate());
    const onHidden = () => {
      if (document.visibilityState === 'hidden') this.leave(true);
      else this.leaveSent = false;
    };
    const onPageHide = () => this.leave(true);
    document.addEventListener('visibilitychange', onHidden);
    globalThis.addEventListener('pagehide', onPageHide);
    this.cleanups.push(
      () => document.removeEventListener('visibilitychange', onHidden),
      () => globalThis.removeEventListener('pagehide', onPageHide),
    );
    if (this.opts.errors ?? true) {
      this.cleanups.push(watchErrors((e) => this.onError(e), this.opts.captureConsole ?? false));
    }
    // Dashboard switch first (off means off); then the levels: ones listed in code win, else the dashboard's.
    // Wrapping a console method costs a little on every call, so only the levels in use are wrapped, using the
    // cached settings (the fresh copy applies from the next page load).
    const remoteLogs = this.remote.consoleLogs;
    const consoleMethods =
      !remoteLogs.enabled || this.opts.console === false
        ? []
        : (this.opts.console ?? remoteLogs.levels);
    if (consoleMethods.length > 0) {
      this.cleanups.push(
        watchConsole(consoleMethods, (level, message) => this.onConsole(level, message)),
      );
    }
    if (this.opts.behavior ?? true) {
      this.interactions = new Interactions({
        click: (c) => this.active && this.add('click', { ...c }),
        rageClick: (c) => this.active && this.add('rage_click', { ...c }),
        deadClick: (c) => this.active && this.add('dead_click', { ...c }),
      });
      this.interactions.start();
      this.cleanups.push(() => this.interactions?.stop());
    }
    if (this.opts.network ?? true) {
      const endpoint = `${this.opts.host.replace(/\/+$/, '')}/v1/`;
      const targets = this.opts.tracePropagationTargets ?? [globalThis.location.origin];
      this.cleanups.push(
        watchNetwork({
          ignore: (url) => url.startsWith(endpoint),
          propagate: (url) =>
            targets.some((t) => (typeof t === 'string' ? url.startsWith(t) : t.test(url))),
          onRequest: (r) => this.onRequest(r),
          capture: () => ({
            headers: this.remote.network.headers,
            request: this.remote.network.requestBody,
            response: this.remote.network.responseBody,
          }),
          onStart: () => this.interactions?.noteNetwork(),
        }),
      );
    }
    this.pageview(true);
    void this.loadRemote();
  }

  stop(): void {
    this.replay?.stop();
    this.replay = null;
    this.stopNavigation?.();
    this.stopNavigation = null;
    for (const c of this.cleanups.splice(0)) c();
    this.transport.stop();
  }

  identify(userId: string, traits?: Props): void {
    if (!this.active || !userId) return;
    this.userId = String(userId).slice(0, 256);
    this.store.set(USER, this.userId);
    this.add('identify', { userId: this.userId, ...(traits ? { traits } : {}) });
  }

  track(name: string, props?: Props): void {
    if (!this.active || !name) return;
    this.add('custom', { name: String(name).slice(0, 200), ...(props ? { props } : {}) });
    // An event trigger starts recording from this moment, for the rest of the session.
    const sessionId = this.session.peek();
    if (sessionId && this.remote.conditions.eventTriggers.includes(name)) {
      this.store.set(ARMED, sessionId);
      this.syncReplay();
    }
  }

  captureException(error: unknown, extra?: Props): void {
    if (!this.active) return;
    const e = error instanceof Error ? error : new Error(String(error));
    this.recordError(
      { name: e.name, message: e.message, stack: e.stack ?? '', source: 'manual' },
      extra,
    );
  }

  /** Forget the user: new anonymous id, new session. Call it on logout. */
  reset(): void {
    this.userId = null;
    this.store.remove(USER);
    this.store.remove(ANON);
    this.session.clear();
    this.anonId = '';
    if (this.active) this.ensureAnon();
  }

  optOut(): void {
    this.store.set(OPT_OUT, '1');
    this.store.remove(ANON);
    this.store.remove(USER);
    this.session.clear();
    this.anonId = '';
    this.userId = null;
    this.active = false;
    this.replay?.stop();
    this.replay = null;
    this.transport.clear();
  }

  optIn(): void {
    this.store.remove(OPT_OUT);
    const wasActive = this.active;
    this.active = !((this.opts.respectDoNotTrack ?? true) && doNotTrack());
    if (this.active && !wasActive) {
      this.ensureAnon();
      if (!this.stopNavigation) this.start();
      else {
        this.pageview(true);
        this.syncReplay();
      }
    }
  }

  flush(): Promise<void> {
    return this.transport.flush();
  }

  // ---- internals ----

  /** Fetches fresh settings once per page load. Recording waits for it (up to 2.5 s), everything else does not. */
  private async loadRemote(): Promise<void> {
    const fresh = await fetchConfig(this.opts.host, this.opts.key);
    if (fresh) {
      this.remote = fresh;
      this.store.set(CONFIG_KEY, JSON.stringify(fresh));
    }
    this.remoteLoaded = true;
    this.syncReplay();
  }

  /** Is this the moment to record? Combines the dashboard settings with what the page's code allows. */
  private replayWanted(): boolean {
    const code = this.opts.replay;
    const c = this.remote.conditions;
    if (code === false || !this.remote.recordSessions) return false;
    const href = globalThis.location.href.split('#')[0] ?? '';
    if (matchesUrl(c.urlBlock, href)) return false;
    // Sampling is decided per session from the session id, so every page of one visit agrees.
    const sessionId = this.session.peek();
    const rate = Math.min(1, Math.max(0, Math.min(code?.sampleRate ?? 1, c.sampleRate)));
    if (!sessionId || sampleValue(sessionId) >= rate) return false;
    if (c.urlAllow.length === 0 && c.eventTriggers.length === 0) return true;
    if (this.store.get(ARMED) === sessionId) return true;
    if (matchesUrl(c.urlAllow, href)) {
      this.store.set(ARMED, sessionId);
      return true;
    }
    return false;
  }

  /** Starts or stops the recorder to match `replayWanted()`. Called on load, navigation and event triggers. */
  private syncReplay(): void {
    if (!this.remoteLoaded || !this.active) return;
    const want = this.replayWanted();
    if (want && !this.replay) this.startReplay();
    else if (!want && this.replay) {
      this.replay.stop();
      this.replay = null;
    }
  }

  private startReplay(): void {
    const cfg = this.opts.replay;
    if (cfg === false || !this.loadReplay || this.replay || this.replayStarting || !this.active)
      return;
    if (typeof MutationObserver === 'undefined') return;
    this.replayStarting = true;
    const endpoint = `${this.opts.host.replace(/\/+$/, '')}/v1/r`;
    this.loadReplay()
      .then((mod) => {
        if (!this.active) return;
        this.replay = mod.startReplay({
          endpoint,
          key: this.opts.key,
          context: () => {
            const id = this.session.peek();
            return id ? { session_id: id, anon_id: this.anonId, user_id: this.userId } : null;
          },
          flushEvents: () => this.transport.flush(),
          nextSeq: (id) => this.nextReplaySeq(id),
          maxSessionMinutes: Math.min(
            cfg?.maxSessionMinutes ?? 60,
            this.remote.conditions.maxSessionMinutes,
          ),
          minDurationMs: this.remote.conditions.minDurationSeconds * 1000,
          canvas: this.remote.canvas,
          privacy: this.remote.privacy,
          maxBytes: cfg?.maxBytes ?? 10 * 1024 * 1024,
          log: (...a) => this.log(...a),
        });
      })
      .catch((e: unknown) => this.log('replay unavailable', e))
      .finally(() => {
        this.replayStarting = false;
      });
  }

  /** Chunk numbers count up within a session, across page loads (stored, so a reload continues the count). */
  private nextReplaySeq(sessionId: string): number {
    const raw = this.store.get(REPLAY_SEQ);
    const [id, n] = raw ? raw.split('|') : [];
    const next = id === sessionId ? Number(n) || 0 : 0;
    this.store.set(REPLAY_SEQ, `${sessionId}|${next + 1}`);
    return next;
  }

  private onConsole(level: string, message: string): void {
    if (!this.active) return;
    const now = Date.now();
    if (now - this.logBudget.windowStart > 60_000) this.logBudget = { windowStart: now, used: 0 };
    if (this.logBudget.used >= LOGS_PER_MINUTE) return;
    this.logBudget.used += 1;
    this.add('log', { level, message });
  }

  private onError(e: ErrorInfo): void {
    if (this.active) this.recordError(e);
  }

  private recordError(
    e: Omit<ErrorInfo, 'source'> & { source: ErrorInfo['source'] | 'manual' },
    extra?: Props,
  ): void {
    const now = Date.now();
    if (now - this.errorBudget.windowStart > 60_000)
      this.errorBudget = { windowStart: now, used: 0 };
    if (this.errorBudget.used >= ERRORS_PER_MINUTE) return;
    this.errorBudget.used += 1;
    const failed = this.lastFailedRequest;
    this.add('error', {
      name: e.name.slice(0, 100),
      message: e.message.slice(0, MAX_TEXT),
      stack: e.stack.slice(0, MAX_STACK),
      source: e.source,
      ...(failed && now - failed.at < FAILED_REQUEST_LINK_MS ? { request_id: failed.id } : {}),
      ...(extra ? { extra } : {}),
    });
  }

  private onRequest(r: RequestInfo): void {
    if (!this.active) return;
    const net = this.remote.network;
    if (!net.timings || matchesUrl(net.ignoreUrls, r.target)) return;
    if ((r.status === 0 || r.status >= 400) && r.requestId) {
      this.lastFailedRequest = { id: r.requestId, at: Date.now() };
    }
    this.add('request', {
      method: r.method,
      target: sanitizeUrl(r.target),
      status: r.status,
      duration_ms: r.durationMs,
      ...(r.requestId ? { request_id: r.requestId } : {}),
      ...(r.traceId ? { trace_id: r.traceId } : {}),
      ...this.detailProps(r, net),
    });
  }

  /** Headers and bodies the project switched on. Credential headers never leave the page; the server scrubs the rest. */
  private detailProps(r: RequestInfo, net: RecordingConfig['network']): Props {
    const d = r.detail;
    if (!d) return {};
    const out: Props = {};
    if (net.headers && d.reqHeaders) out.req_headers = safeHeaders(d.reqHeaders);
    if (net.headers && d.resHeaders) out.res_headers = safeHeaders(d.resHeaders);
    if (net.requestBody && d.reqBody) out.req_body = d.reqBody.slice(0, BODY_MAX);
    if (net.responseBody && d.resBody) out.res_body = d.resBody.slice(0, BODY_MAX);
    return out;
  }

  private ensureAnon(): void {
    if (this.anonId) return;
    this.anonId = uuid();
    this.store.set(ANON, this.anonId);
  }

  private context(): Context {
    this.ensureAnon();
    return { session_id: this.session.touch(), anon_id: this.anonId, user_id: this.userId };
  }

  private add(type: WireEvent['type'], props: Props, href?: string): void {
    try {
      const max =
        type === 'interaction_summary'
          ? SUMMARY_MAX_PROPS_BYTES
          : type === 'request'
            ? REQUEST_MAX_PROPS_BYTES
            : MAX_PROPS_BYTES;
      if (JSON.stringify(props).length > max) {
        this.log('props too large, dropped for', type);
        props = {};
      }
      const url = href ?? sanitizeUrl(globalThis.location.href);
      const event: WireEvent = { id: uuid(), type, ts: Date.now(), url, props };
      if (this.opts.routeResolver) {
        try {
          event.route = this.opts.routeResolver(url).slice(0, 512);
        } catch {
          // a throwing resolver must not lose the event; the server normalizes the route
        }
      }
      const first = !this.firstEventSent;
      this.firstEventSent = true;
      this.transport.enqueue(event, this.context(), first ? FIRST_SEND_MS : undefined);
      this.log('queued', type);
    } catch (e) {
      this.log('could not queue event', e);
    }
  }

  private currentPath(): string {
    const l = globalThis.location;
    return `${l.pathname}${l.search}`;
  }

  private onNavigate(): void {
    if (!this.active || this.currentPath() === this.lastUrl) return;
    this.leave(false);
    this.pageview(false);
    this.syncReplay();
  }

  private pageview(initial: boolean): void {
    this.lastUrl = this.currentPath();
    this.pageHref = sanitizeUrl(globalThis.location.href);
    this.pageStart = Date.now();
    this.leaveSent = false;
    this.interactions?.newPage();
    const props: Props = {};
    if (initial && document.referrer) props.referrer = sanitizeUrl(document.referrer);
    this.add('pageview', props);
  }

  /** Time on page, sent once per page when the user leaves it or hides the tab (M5 adds more fields). */
  private leave(flushNow: boolean): void {
    if (!this.active) return;
    if (!this.leaveSent && this.pageStart) {
      this.leaveSent = true;
      this.add(
        'interaction_summary',
        { time_on_page_ms: Date.now() - this.pageStart, ...this.interactions?.summary() },
        this.pageHref,
      );
    }
    if (flushNow) this.transport.flushOnLeave();
  }

  private log(...args: unknown[]): void {
    if (this.opts.debug) console.debug(SDK_LOG_TAG, ...args);
  }
}
