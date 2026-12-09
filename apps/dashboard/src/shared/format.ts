const numberFormat = new Intl.NumberFormat();
export const formatNumber = (n: number): string => numberFormat.format(n);

/** `0s`, `45s`, `3m 12s`, `2h 5m`. */
export function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const dayFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const hourFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric' });

/** "just now", "5 min ago", "3 h ago", "2 d ago", then a date. The exact time goes in a tooltip. */
export function formatRelative(ts: number, now: number = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - ts) / 1000));
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} d ago`;
  return dateFormat.format(ts);
}

/** The exact moment, in the viewer's time zone. Pair it with `isoUtc` in a tooltip. */
export const formatDateTime = (ts: number): string => dateFormat.format(ts);
export const isoUtc = (ts: number): string => new Date(ts).toISOString();

/**
 * Label for a series point key: `2026-12-07` or `2026-12-07T14`. The server already put the point in the
 * viewer's time zone, so the numbers are read as plain calendar parts and never shifted again.
 */
export function bucketLabel(key: string): string {
  const [day = '', hour] = key.split('T');
  const [y = 1970, m = 1, d = 1] = day.split('-').map(Number);
  return hour === undefined
    ? dayFormat.format(new Date(y, m - 1, d))
    : hourFormat.format(new Date(y, m - 1, d, Number(hour)));
}

/** FNV-1a, 32 bit: a short, stable, non-reversible label for "hide people" mode. Not a security control. */
function shortHash(value: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0').slice(0, 6);
}

/**
 * A person's display name. Anonymous visitors get a short, stable label. With `anonymize` on (the "Hide
 * people" preference), the real id is replaced by a hash so screenshots and shared screens show no identity.
 */
export function personName(
  p: { userId: string | null; anonId: string },
  anonymize = false,
): string {
  if (anonymize) return `Person ${shortHash(p.userId ?? p.anonId)}`;
  return p.userId ?? `Visitor ${p.anonId.slice(0, 6)}`;
}

/** `0` to `1` as `12%`; under 1% keeps one decimal so a small rate does not read as zero. */
export function formatPercent(ratio: number): string {
  const p = ratio * 100;
  if (p === 0) return '0%';
  return p < 1 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`;
}

/** Plain words for the pattern flags the server computes. */
export const FLAG_LABELS: Record<string, string> = {
  rage_clicks: 'Rage clicks',
  dead_clicks: 'Dead clicks',
  error_then_leave: 'Left after an error',
  u_turn: 'U-turn',
  form_abandon: 'Abandoned a form',
  long_idle_then_click: 'Long idle, then click',
};
