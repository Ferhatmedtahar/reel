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
/** The first event of a page load goes out fast so a visit shows up in the dashboard within seconds. */
const FIRST_SEND_MS = 1000;
const MAX_PROPS_BYTES = 8 * 1024;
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

  constructor(
    private readonly opts: InitOptions,
    private readonly loadReplay?: ReplayLoader,
  ) {
    const respectDnt = opts.respectDoNotTrack ?? true;
    this.active = !(respectDnt && doNotTrack()) && this.store.get(OPT_OUT) !== '1';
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
    const consoleMethods = this.opts.console ?? ['error', 'warn'];
    if (consoleMethods && consoleMethods.length > 0) {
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
          onStart: () => this.interactions?.noteNetwork(),
        }),
      );
    }
    this.pageview(true);
    this.startReplay();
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
        this.startReplay();
      }
    }
  }

  flush(): Promise<void> {
    return this.transport.flush();
  }

  // ---- internals ----

  /**
   * Sampling is decided per session from the session id, so every page of one visit agrees and no state is
   * stored. The recorder is fetched only when this session is sampled in.
   */
  private startReplay(): void {
    const cfg = this.opts.replay;
    if (cfg === false || !this.loadReplay || this.replay || this.replayStarting || !this.active)
      return;
    if (typeof MutationObserver === 'undefined') return;
    const rate = Math.min(1, Math.max(0, cfg?.sampleRate ?? 1));
    const sessionId = this.session.peek();
    if (!sessionId || sampleValue(sessionId) >= rate) return;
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
          maxSessionMinutes: cfg?.maxSessionMinutes ?? 60,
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
    });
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
      const max = type === 'interaction_summary' ? SUMMARY_MAX_PROPS_BYTES : MAX_PROPS_BYTES;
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
