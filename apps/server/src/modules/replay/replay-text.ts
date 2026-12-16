import { sanitizeUrl, scrubText, type TimelineItem } from '@app/shared';
import {
  applyMutation,
  clip,
  collapse,
  createMirror,
  RR,
  type Mirror,
  type MNode,
} from './replay-mirror.ts';

/** Most lines one story returns; the rest is cut with a note. */
export const STORY_MAX_LINES = 400;
/** Longest text of one line. */
export const LINE_MAX = 160;
/** Longest page text `pageOutline` returns. */
export const PAGE_MAX_TEXT = 20_000;
/** Items per list (headings, buttons...) in a page outline. */
const LIST_MAX = 100;
/** Identical lines closer than this are shown once. */
const SAME_LINE_MS = 2000;

/** One recorded chunk: its events and the server-clock time of its first event (`replay_chunks.first_ts`). */
export interface ChunkEvents {
  firstTs: number;
  events: unknown[];
}

export interface StoryLine {
  ts: number;
  /** `page`, `click`, `input`, `text`, `alert`, `alert_gone`, or a timeline kind (`error`, `request`...). */
  kind: string;
  text: string;
}

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const isEvent = (v: unknown): v is { type: number; timestamp: number; data?: unknown } =>
  isObj(v) &&
  typeof v.type === 'number' &&
  typeof v.timestamp === 'number' &&
  Number.isFinite(v.timestamp);

/**
 * Chunk events carry the visitor's clock. Ingest stored `firstTs` already shifted by the batch's clock skew, so
 * the same shift puts every event of the chunk on the server clock, in line with timeline items.
 */
function skewOf(chunk: ChunkEvents): number {
  let min = Infinity;
  for (const e of chunk.events) if (isEvent(e)) min = Math.min(min, e.timestamp);
  return Number.isFinite(min) ? chunk.firstTs - min : 0;
}

/**
 * Reads a recording chunk by chunk into a text mirror, and writes a line for each moment a person would notice:
 * a page load, a click, typing (never the value), text or an alert appearing, an alert going away.
 */
export function createStoryReader() {
  const mirror = createMirror();
  const lines: StoryLine[] = [];
  let href: string | null = null;
  let viewport: { width: number; height: number } | null = null;
  let lastInputId: number | null = null;

  const push = (ts: number, kind: string, text: string) => {
    const t = clip(collapse(text), LINE_MAX);
    if (!t) return;
    const prev = lines[lines.length - 1];
    if (prev && prev.kind === kind && prev.text === t && ts - prev.ts < SAME_LINE_MS) return;
    if (kind !== 'input') lastInputId = null;
    lines.push({ ts, kind, text: t });
  };

  const quote = (s: string) => `'${clip(s, LINE_MAX - 20)}'`;

  function onMutation(ts: number, data: Raw) {
    const { added, alertsGone, alertTexts } = applyMutation(mirror, data);
    for (const t of alertsGone) push(ts, 'alert_gone', `Alert closed: ${quote(t)}`);
    const plain: string[] = [];
    for (const id of added) {
      if (mirror.isHidden(id)) continue;
      const text = mirror.textOf(id, 300);
      if (text.replace(/[^\p{L}\p{N}]/gu, '').length < 3) continue;
      const root = mirror.alertRoot(id);
      if (root) push(ts, 'alert', `Alert: ${quote(mirror.textOf(root.id, 300) || text)}`);
      else plain.push(text);
    }
    if (plain.length) push(ts, 'text', `Text appeared: ${quote(plain.join(' · '))}`);
    const changed = new Set<number>();
    for (const id of alertTexts) {
      const root = mirror.alertRoot(id);
      if (!root || changed.has(root.id) || mirror.isHidden(root.id)) continue;
      changed.add(root.id);
      const text = mirror.textOf(root.id, 300);
      if (text) push(ts, 'alert', `Alert: ${quote(text)}`);
    }
  }

  function onInput(ts: number, data: Raw) {
    if (typeof data.id !== 'number' || data.userTriggered === false) return;
    const prev = lines[lines.length - 1];
    if (prev?.kind === 'input' && lastInputId === data.id) return; // still typing in the same field
    const what = mirror.describe(data.id);
    let text: string;
    if (what.startsWith('checkbox') || what.startsWith('radio'))
      text = `${data.isChecked ? 'Checked' : 'Unchecked'} ${what}`;
    else if (mirror.get(data.id)?.tag === 'select') text = `Chose an option in ${what}`;
    else text = `Typed in ${what}`; // the value is never read
    push(ts, 'input', text);
    lastInputId = data.id;
  }

  return {
    mirror,
    lines,
    get href() {
      return href;
    },
    get viewport() {
      return viewport;
    },
    /** Applies one chunk; with `until`, events after that server time are ignored. */
    read(chunk: ChunkEvents, until = Infinity) {
      const skew = skewOf(chunk);
      for (const e of chunk.events) {
        if (!isEvent(e)) continue;
        const ts = e.timestamp + skew;
        if (ts > until) break;
        const data = isObj(e.data) ? e.data : {};
        if (e.type === RR.Meta) {
          if (typeof data.href === 'string') href = sanitizeUrl(data.href);
          const w = typeof data.width === 'number' ? data.width : 0;
          const h = typeof data.height === 'number' ? data.height : 0;
          viewport = w && h ? { width: w, height: h } : viewport;
          if (href) push(ts, 'page', `Page loaded: ${href}${w && h ? ` (${w}x${h})` : ''}`);
        } else if (e.type === RR.FullSnapshot) {
          mirror.load(data.node);
        } else if (e.type === RR.IncrementalSnapshot) {
          if (data.source === RR.Mutation) onMutation(ts, data);
          else if (data.source === RR.MouseInteraction && data.type === RR.Click) {
            if (typeof data.id === 'number')
              push(ts, 'click', `Clicked ${mirror.describe(data.id)}`);
          } else if (data.source === RR.Input) onInput(ts, data);
        }
      }
    },
  };
}

/** `m:ss`, or `h:mm:ss` past an hour. */
export function formatOffset(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

export interface Story {
  lines: (StoryLine & { offset: string })[];
  cut: boolean;
}

/**
 * Merges what the recording shows with the session timeline (errors, requests, console, backend), in time
 * order, scrubbed and capped. `startTs` is where offsets count from.
 */
export function mergeStory(
  recorded: StoryLine[],
  timeline: TimelineItem[],
  startTs: number,
): Story {
  const all: StoryLine[] = [
    ...recorded,
    ...timeline.map((t) => ({
      ts: t.ts,
      kind: t.kind as string,
      text: clip(collapse(t.label), LINE_MAX),
    })),
  ];
  // Stable sort: at the same moment, what the user saw comes before what the timeline logged.
  all.sort((a, b) => a.ts - b.ts);
  const cut = all.length > STORY_MAX_LINES;
  return {
    lines: all.slice(0, STORY_MAX_LINES).map((l) => ({
      ts: l.ts,
      offset: formatOffset(l.ts - startTs),
      kind: l.kind,
      text: scrubText(l.text),
    })),
    cut,
  };
}

export interface PageOutline {
  url: string | null;
  viewport: { width: number; height: number } | null;
  title: string | null;
  headings: string[];
  alerts: string[];
  buttons: string[];
  links: string[];
  fields: string[];
  text: string;
  cut: boolean;
}

const BUTTON_INPUTS = new Set(['submit', 'button', 'reset', 'image']);

/** What a person could read on the page in the mirror: an outline first, then the visible text. Scrubbed. */
export function pageOutline(
  mirror: Mirror,
  meta: { href: string | null; viewport: PageOutline['viewport'] },
): PageOutline {
  const lists = { headings: [], alerts: [], buttons: [], links: [], fields: [] } as Record<
    'headings' | 'alerts' | 'buttons' | 'links' | 'fields',
    string[]
  >;
  const add = (list: keyof typeof lists, value: string) => {
    const v = clip(scrubText(collapse(value)), LINE_MAX);
    if (v && lists[list].length < LIST_MAX && !lists[list].includes(v)) lists[list].push(v);
  };
  let title: string | null = null;
  let body: MNode | undefined;
  for (const n of mirror.nodes.values()) {
    if (n.tag === 'title' && title === null) title = scrubText(mirror.textOf(n.id, 200)) || null;
    if (n.tag === 'body') body = n;
  }

  const root = mirror.root;
  const stack = root === null ? [] : [root];
  while (stack.length) {
    const n = mirror.get(stack.pop()!);
    if (!n || n.type === 3) continue;
    if (n.type === 0) {
      for (let i = n.children.length - 1; i >= 0; i--) stack.push(n.children[i]!);
      continue;
    }
    if (['script', 'style', 'noscript', 'template', 'head', 'svg'].includes(n.tag)) continue;
    if (n.attrs.has('hidden') || n.attrs.get('aria-hidden') === 'true' || mirror.isBlocked(n))
      continue;
    const role = n.attrs.get('role') ?? '';
    const type = (n.attrs.get('type') ?? 'text').toLowerCase();
    if (/^h[1-6]$/.test(n.tag)) add('headings', mirror.textOf(n.id, 200));
    if (mirror.alertRoot(n.id)?.id === n.id) {
      const t = mirror.textOf(n.id, 300);
      if (t) add('alerts', t);
    }
    if (n.tag === 'button' || role === 'button' || (n.tag === 'input' && BUTTON_INPUTS.has(type)))
      add('buttons', mirror.describe(n.id));
    else if (n.tag === 'a' || role === 'link') add('links', mirror.describe(n.id));
    else if (['input', 'textarea', 'select'].includes(n.tag) && type !== 'hidden')
      add('fields', mirror.describe(n.id));
    for (let i = n.children.length - 1; i >= 0; i--) stack.push(n.children[i]!);
  }

  const start = body?.id ?? root;
  const raw = start === null || start === undefined ? '' : mirror.textOf(start, PAGE_MAX_TEXT + 1);
  const cut = raw.length >= PAGE_MAX_TEXT || mirror.truncated;
  return {
    url: meta.href,
    viewport: meta.viewport,
    title,
    ...lists,
    text: scrubText(clip(raw, PAGE_MAX_TEXT)),
    cut,
  };
}
