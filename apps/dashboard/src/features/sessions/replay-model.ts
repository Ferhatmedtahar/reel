import { replayOffsetFor, type TimelineItem } from '@app/shared';

/** A recorded rrweb event. Only the fields the app reads are typed. */
export interface RecordedEvent {
  type: number;
  timestamp: number;
  data?: unknown;
}

/** Chunks arrive in order, but a second tab of one session can interleave: sort by time, keep ties stable. */
export function mergeChunks(chunks: RecordedEvent[][]): RecordedEvent[] {
  return chunks
    .flat()
    .map((e, i) => [e, i] as const)
    .sort((a, b) => a[0].timestamp - b[0].timestamp || a[1] - b[1])
    .map(([e]) => e);
}

/**
 * Where the player starts. `?t=<ms>` is an exact position. `?at=<server time>` is what alerts link with: the
 * moment of an error, turned into an offset here because only now is it known when the recording began.
 */
export function initialSeek(
  params: URLSearchParams,
  firstTs: number | null,
  totalMs: number,
): number {
  const clamp = (ms: number) => Math.min(Math.max(0, ms), Math.max(0, totalMs));
  const t = params.get('t');
  if (t !== null && /^\d+$/.test(t)) return clamp(Number(t));
  const at = params.get('at');
  if (at !== null && /^\d+$/.test(at)) return clamp(replayOffsetFor(Number(at), firstTs));
  return 0;
}

export interface Marker {
  id: string;
  kind: TimelineItem['kind'] | 'mark';
  /** Position in the recording, ms. */
  offsetMs: number;
  label: string;
  issueId: string | null;
  detail?: TimelineItem['detail'];
}

/**
 * Timeline items that fall inside the recording, in order. Events before the recording began clamp to 0.
 * Without a recording (`firstTs` null) every item is kept, timed from the first one, so the session's pages,
 * errors and console output still show.
 */
export function toMarkers(
  items: TimelineItem[],
  marks: { id: string; offsetMs: number; note: string }[],
  firstTs: number | null,
  totalMs: number,
): Marker[] {
  const out: Marker[] = [];
  const recorded = firstTs !== null;
  const base = firstTs ?? Math.min(...items.map((i) => i.ts));
  if (items.length) {
    for (const i of items) {
      const offsetMs = i.ts - base;
      if (recorded && offsetMs > totalMs) continue;
      out.push({
        id: i.id,
        kind: i.kind,
        offsetMs: Math.max(0, offsetMs),
        label: i.label,
        issueId: i.issueId,
        ...(i.detail ? { detail: i.detail } : {}),
      });
    }
  }
  for (const m of marks) {
    out.push({ id: m.id, kind: 'mark', offsetMs: m.offsetMs, label: m.note, issueId: null });
  }
  return out.sort((a, b) => a.offsetMs - b.offsetMs);
}

/** `j` and `k`: the next or previous error, strictly after or before the current position (with slack). */
export function neighbourError(
  markers: Marker[],
  currentMs: number,
  direction: 1 | -1,
): Marker | undefined {
  const errors = markers.filter((m) => m.kind === 'error');
  const SLACK = 500;
  return direction === 1
    ? errors.find((m) => m.offsetMs > currentMs + SLACK)
    : [...errors].reverse().find((m) => m.offsetMs < currentMs - SLACK);
}

/** Where a click on a marker seeks: the marker's moment, a little earlier for errors (the lead-in). */
export function seekTargetFor(marker: Marker, leadInMs: number): number {
  return marker.kind === 'error' ? Math.max(0, marker.offsetMs - leadInMs) : marker.offsetMs;
}

export const clampMs = (ms: number, total: number) => Math.min(Math.max(0, ms), Math.max(0, total));

/** `m:ss`, or `h:mm:ss` over an hour. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}
