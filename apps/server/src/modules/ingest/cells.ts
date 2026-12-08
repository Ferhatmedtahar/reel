import { HEATMAP_COLUMNS, HEATMAP_MAX_CELLS, HEATMAP_MAX_ROWS } from '@app/shared';

/** Most clicks or moves one cell can add from one page summary. Stops a forged summary skewing a map. */
const MAX_PER_CELL = 10_000;

/**
 * Pure: the valid cells of one summary list. Anything malformed is dropped silently: summaries are
 * untrusted input, and a bad cell must never fail the batch.
 */
export function parseCells(raw: unknown): [number, number, number][] {
  if (!Array.isArray(raw)) return [];
  const out: [number, number, number][] = [];
  for (const c of raw.slice(0, HEATMAP_MAX_CELLS)) {
    if (!Array.isArray(c) || c.length !== 3) continue;
    const [x, y, n] = c as unknown[];
    if (
      Number.isInteger(x) &&
      Number.isInteger(y) &&
      Number.isInteger(n) &&
      (x as number) >= 0 &&
      (x as number) < HEATMAP_COLUMNS &&
      (y as number) >= 0 &&
      (y as number) < HEATMAP_MAX_ROWS &&
      (n as number) > 0
    ) {
      out.push([x as number, y as number, Math.min(n as number, MAX_PER_CELL)]);
    }
  }
  return out;
}

export const DAY_MS = 86_400_000;
export const utcDay = (ts: number) => Math.floor(ts / DAY_MS) * DAY_MS;
