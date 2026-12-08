import {
  HEATMAP_COLUMNS,
  HEATMAP_MAX_CELLS,
  HEATMAP_MAX_ROWS,
  HEATMAP_ROW_PX,
} from '@app/shared/grid';

/**
 * Behaviour capture (brief section 5): clicks, rage and dead clicks, scroll depth, mouse movement, idle time,
 * hover dwell and form abandonment. It never reads text: a click is described by a CSS selector path and a position.
 */

export interface ClickInfo {
  selector: string;
  x: number;
  y: number;
}

export interface PageSummary {
  clicks: number;
  rage_clicks: number;
  dead_clicks: number;
  scroll_max_pct: number;
  move_distance_px: number;
  move_direction_changes: number;
  idle_ms: number;
  time_to_first_click_ms: number | null;
  hover_dwell: { selector: string; ms: number }[];
  form_abandon: boolean;
  long_idle_click: boolean;
  /** Heatmap cells `[column, row, count]`, busiest first (M6). */
  click_cells: [number, number, number][];
  move_cells: [number, number, number][];
}

export interface InteractionHandlers {
  click(info: ClickInfo): void;
  rageClick(info: ClickInfo & { count: number }): void;
  deadClick(info: ClickInfo): void;
}

/** 3 or more clicks within 1 s, all within 30 px of the first (brief section 5). */
export const RAGE_CLICKS = 3;
export const RAGE_WINDOW_MS = 1000;
export const RAGE_RADIUS_PX = 30;
/** A click that changes nothing within a second is dead. */
export const DEAD_WAIT_MS = 1000;
const IDLE_GAP_MS = 5000;
const LONG_IDLE_MS = 60_000;
const MOVE_SAMPLE_MS = 50;
const MIN_SEGMENT_PX = 4;
const MIN_DWELL_MS = 300;
/** At most this many click events per page: a stuck key or a script must not flood ingest. */
const MAX_CLICK_EVENTS = 200;
/** Only things people expect to react can be "dead". Plain text and form fields do not count. */
const ACTIONABLE =
  'a[href], button, summary, [role="button"], [role="link"], [role="menuitem"], [role="tab"]';
const FORM_FIELD =
  'input:not([type="button"]):not([type="submit"]):not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), textarea, select';

/** Document-relative position (viewport position plus scroll), the same space heatmaps use. */
const pageX = (e: MouseEvent) => e.clientX + (globalThis.scrollX || 0);
const pageY = (e: MouseEvent) => e.clientY + (globalThis.scrollY || 0);

/** Duck-typed so it also works for elements from another window or a test DOM. */
const asElement = (t: EventTarget | null): Element | null =>
  t && (t as Node).nodeType === 1 ? (t as Element) : null;

const selectorCache = new WeakMap<Element, string>();

/** `div#cart > ul.items > li:nth-of-type(2) > button.buy`: structure only, never text or attribute values. */
export function selectorFor(el: Element): string {
  const cached = selectorCache.get(el);
  if (cached) return cached;
  const parts: string[] = [];
  let node: Element | null = el;
  for (let depth = 0; node && depth < 5 && node.nodeType === 1; depth++) {
    const tag = node.tagName.toLowerCase();
    if (tag === 'html' || tag === 'body') break;
    let part = tag;
    const id = node.id;
    // Generated ids (React `:r1:`, long hashes) change on every load and would split one button into many.
    if (id && /^[A-Za-z][\w-]{0,30}$/.test(id) && !/\d{4,}/.test(id)) {
      parts.unshift(`${part}#${id}`);
      break;
    }
    const classes = [...(node.classList ?? [])]
      .filter((c) => /^[A-Za-z][\w-]{0,30}$/.test(c) && !/\d{3,}/.test(c))
      .slice(0, 2);
    if (classes.length) part += `.${classes.join('.')}`;
    const parent: Element | null = node.parentElement;
    if (parent) {
      const same = [...parent.children].filter((c) => c.tagName === node!.tagName);
      if (same.length > 1) part += `:nth-of-type(${same.indexOf(node) + 1})`;
    }
    parts.unshift(part);
    node = parent;
  }
  const out = parts.join(' > ').slice(0, 300) || el.tagName.toLowerCase();
  selectorCache.set(el, out);
  return out;
}

/** The grid cell of a document position, or null when it is off the page. */
export function cellOf(x: number, y: number, docWidth: number): [number, number] | null {
  if (!(docWidth > 0) || x < 0 || y < 0) return null;
  const col = Math.min(HEATMAP_COLUMNS - 1, Math.floor((x / docWidth) * HEATMAP_COLUMNS));
  const row = Math.floor(y / HEATMAP_ROW_PX);
  return row < HEATMAP_MAX_ROWS ? [col, row] : null;
}

const docWidth = () =>
  Math.max(document.documentElement?.scrollWidth ?? 0, globalThis.innerWidth || 0);

function addCell(cells: Map<string, number>, x: number, y: number): void {
  const c = cellOf(x, y, docWidth());
  if (!c) return;
  const key = `${c[0]}:${c[1]}`;
  // Past the cap only cells already seen keep counting, so one page cannot grow without bound.
  if (!cells.has(key) && cells.size >= HEATMAP_MAX_CELLS * 4) return;
  cells.set(key, (cells.get(key) ?? 0) + 1);
}

function topCells(cells: Map<string, number>): [number, number, number][] {
  return [...cells]
    .map(([k, n]) => {
      const [x, y] = k.split(':').map(Number) as [number, number];
      return [x, y, n] as [number, number, number];
    })
    .sort((a, b) => b[2] - a[2])
    .slice(0, HEATMAP_MAX_CELLS);
}

export class Interactions {
  private recent: { ts: number; x: number; y: number }[] = [];
  private rageActive = false;
  private clicksSent = 0;
  private pending = new Set<ReturnType<typeof setTimeout>>();
  private mutations = 0;
  private observer?: MutationObserver;
  private cleanups: (() => void)[] = [];
  // per page
  private s!: PageSummary;
  private pageStart = 0;
  private lastActivity = 0;
  private lastMove: { x: number; y: number; ts: number } | null = null;
  private lastVector: { dx: number; dy: number } | null = null;
  private hover: { selector: string; since: number } | null = null;
  private dwell = new Map<string, number>();
  private formFocus = false;
  private formSubmit = false;
  private hiddenAt: number | null = null;
  private clickCells = new Map<string, number>();
  private moveCells = new Map<string, number>();

  constructor(
    private readonly on: InteractionHandlers,
    private readonly now: () => number = Date.now,
  ) {
    this.newPage();
  }

  start(): void {
    const doc = document;
    const win = globalThis;
    const add = <K extends keyof DocumentEventMap>(
      type: K,
      fn: (e: DocumentEventMap[K]) => void,
      target: Document | Window = doc,
    ) => {
      const handler = (e: Event) => {
        try {
          fn(e as DocumentEventMap[K]);
        } catch {
          // never throw into the host page
        }
      };
      target.addEventListener(type, handler, { capture: true, passive: true });
      this.cleanups.push(() => target.removeEventListener(type, handler, { capture: true }));
    };
    add('click', (e) => this.onClick(e));
    add('mousemove', (e) => this.onMove(e));
    add('mouseover', (e) => this.onHover(e));
    add('keydown', () => this.activity());
    add('touchstart', () => this.activity());
    add('scroll', () => this.onScroll(), win as unknown as Document);
    add('focusin', (e) => {
      const t = e.target as Element | null;
      if (t?.matches?.(FORM_FIELD)) this.formFocus = true;
    });
    add('submit', () => {
      this.formSubmit = true;
    });
    add('visibilitychange', () => {
      if (doc.visibilityState === 'hidden') this.hiddenAt = this.now();
      else if (this.hiddenAt !== null) {
        // Time in a background tab is not idle time.
        this.lastActivity = this.now();
        this.hiddenAt = null;
      }
    });
    if (typeof MutationObserver === 'function' && doc.documentElement) {
      this.observer = new MutationObserver((list) => {
        this.mutations += list.length;
      });
      this.observer.observe(doc.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
      });
    }
  }

  stop(): void {
    for (const c of this.cleanups.splice(0)) c();
    this.observer?.disconnect();
    for (const t of this.pending) clearTimeout(t);
    this.pending.clear();
  }

  /** A request started: any click in the last second did something. */
  noteNetwork(): void {
    this.mutations += 1;
  }

  /** Begin counting a new page (first load, or a navigation inside the app). */
  newPage(): void {
    const t = this.now();
    this.pageStart = t;
    this.lastActivity = t;
    this.lastMove = null;
    this.lastVector = null;
    this.hover = null;
    this.dwell = new Map();
    this.formFocus = false;
    this.formSubmit = false;
    this.clicksSent = 0;
    this.clickCells = new Map();
    this.moveCells = new Map();
    this.s = {
      clicks: 0,
      rage_clicks: 0,
      dead_clicks: 0,
      scroll_max_pct: 0,
      move_distance_px: 0,
      move_direction_changes: 0,
      idle_ms: 0,
      time_to_first_click_ms: null,
      hover_dwell: [],
      form_abandon: false,
      long_idle_click: false,
      click_cells: [],
      move_cells: [],
    };
    this.onScroll();
  }

  /** What happened on this page so far. Safe to call more than once. */
  summary(): PageSummary {
    const t = this.now();
    this.closeHover(t);
    let idle = this.s.idle_ms;
    const end = this.hiddenAt ?? t;
    if (end - this.lastActivity >= IDLE_GAP_MS) idle += end - this.lastActivity;
    const hover_dwell = [...this.dwell]
      .map(([selector, ms]) => ({ selector, ms: Math.round(ms) }))
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 5);
    return {
      ...this.s,
      idle_ms: Math.round(idle),
      hover_dwell,
      move_distance_px: Math.round(this.s.move_distance_px),
      form_abandon: this.formFocus && !this.formSubmit,
      click_cells: topCells(this.clickCells),
      move_cells: topCells(this.moveCells),
    };
  }

  // ---- handlers ----

  private activity(): void {
    const t = this.now();
    const gap = t - this.lastActivity;
    if (gap >= IDLE_GAP_MS && this.hiddenAt === null) this.s.idle_ms += gap;
    this.lastActivity = t;
  }

  private onClick(e: MouseEvent): void {
    const t = this.now();
    const gap = t - this.lastActivity;
    if (gap >= LONG_IDLE_MS && this.hiddenAt === null) this.s.long_idle_click = true;
    this.activity();
    const target = asElement(e.target);
    if (!target) return;
    const x = Math.round(pageX(e));
    const y = Math.round(pageY(e));
    const info: ClickInfo = { selector: selectorFor(target), x, y };
    this.s.clicks += 1;
    addCell(this.clickCells, x, y);
    if (this.s.time_to_first_click_ms === null) this.s.time_to_first_click_ms = t - this.pageStart;
    if (this.clicksSent < MAX_CLICK_EVENTS) {
      this.clicksSent += 1;
      this.on.click(info);
    }

    // Rage: the last RAGE_CLICKS clicks inside the window and the radius.
    this.recent = this.recent.filter((c) => t - c.ts <= RAGE_WINDOW_MS);
    this.recent.push({ ts: t, x, y });
    const burst = this.recent.slice(-RAGE_CLICKS);
    const first = burst[0]!;
    const raging =
      burst.length >= RAGE_CLICKS &&
      t - first.ts <= RAGE_WINDOW_MS &&
      burst.every((c) => Math.hypot(c.x - first.x, c.y - first.y) <= RAGE_RADIUS_PX);
    if (raging && !this.rageActive) {
      this.rageActive = true; // one event per burst, not one per extra click
      this.s.rage_clicks += 1;
      this.on.rageClick({ ...info, count: this.recent.length });
    } else if (!raging && this.recent.length < RAGE_CLICKS) {
      this.rageActive = false;
    }
    if (this.recent.length === 1) this.rageActive = false;

    this.watchForDead(target, info);
  }

  private watchForDead(target: Element, info: ClickInfo): void {
    if (!target.closest(ACTIONABLE)) return;
    const before = { mutations: this.mutations, href: globalThis.location?.href };
    const timer = setTimeout(() => {
      this.pending.delete(timer);
      const changed =
        this.mutations !== before.mutations || globalThis.location?.href !== before.href;
      if (changed) return;
      this.s.dead_clicks += 1;
      this.on.deadClick(info);
    }, DEAD_WAIT_MS);
    this.pending.add(timer);
  }

  private onMove(e: MouseEvent): void {
    const t = this.now();
    this.activity();
    const last = this.lastMove;
    if (last && t - last.ts < MOVE_SAMPLE_MS) return;
    const x = pageX(e);
    const y = pageY(e);
    if (last) {
      const dx = x - last.x;
      const dy = y - last.y;
      const len = Math.hypot(dx, dy);
      if (len >= MIN_SEGMENT_PX) {
        this.s.move_distance_px += len;
        const v = this.lastVector;
        // A reversal (the pointer turns back on itself) is the sign of erratic movement.
        if (v && v.dx * dx + v.dy * dy < 0) this.s.move_direction_changes += 1;
        this.lastVector = { dx, dy };
      } else {
        return;
      }
    }
    this.lastMove = { x, y, ts: t };
    addCell(this.moveCells, x, y);
  }

  private onHover(e: MouseEvent): void {
    const t = this.now();
    this.closeHover(t);
    const el = asElement(e.target);
    const interesting = el?.closest(ACTIONABLE) ?? null;
    this.hover = interesting ? { selector: selectorFor(interesting), since: t } : null;
  }

  private closeHover(t: number): void {
    if (!this.hover) return;
    const ms = t - this.hover.since;
    if (ms >= MIN_DWELL_MS)
      this.dwell.set(this.hover.selector, (this.dwell.get(this.hover.selector) ?? 0) + ms);
    this.hover = null;
  }

  private onScroll(): void {
    const el = document.documentElement;
    const total = Math.max(el.scrollHeight, document.body?.scrollHeight ?? 0);
    if (!total) return;
    const seen = (globalThis.scrollY ?? el.scrollTop) + (globalThis.innerHeight || el.clientHeight);
    const pct = Math.min(100, Math.round((seen / total) * 100));
    if (pct > this.s.scroll_max_pct) this.s.scroll_max_pct = pct;
  }
}
