/** All time-zone maths lives here, so the rest of the code deals in plain epoch milliseconds. */
export const QUARTER_HOUR_MS = 15 * 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export type BucketSize = 'hour' | 'day';

/** Short ranges get hourly points, longer ones daily points. */
export function bucketSizeFor(from: number, to: number): BucketSize {
  return to - from <= 2 * DAY_MS ? 'hour' : 'day';
}

/**
 * Turns a timestamp into its label in the viewer's zone: `YYYY-MM-DD` or `YYYY-MM-DDTHH`.
 * Rows are grouped in SQL by 15-minute slots (every real UTC offset is a multiple of 15 minutes, so a
 * slot never straddles a local hour or day boundary) and then labelled here.
 */
export function makeBucketer(tz: string, size: BucketSize) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  });
  return (ts: number): string => {
    const p: Record<string, string> = {};
    for (const part of fmt.formatToParts(ts)) p[part.type] = part.value;
    const day = `${p.year}-${p.month}-${p.day}`;
    return size === 'hour' ? `${day}T${p.hour}` : day;
  };
}

/** Every bucket label in [from, to), in order, so empty days show as zero instead of vanishing. */
export function bucketKeys(from: number, to: number, tz: string, size: BucketSize): string[] {
  const label = makeBucketer(tz, size);
  const step = size === 'hour' ? QUARTER_HOUR_MS : HOUR_MS;
  const keys = new Set<string>();
  for (let t = from; t < to; t += step) keys.add(label(t));
  keys.add(label(to - 1));
  return [...keys];
}
