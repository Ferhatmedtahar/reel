import { z } from 'zod';

export * from './grid.ts';
import { VIEWPORT_CLASSES, type ViewportClass } from './grid.ts';

export const HEATMAP_KINDS = ['click', 'move', 'scroll'] as const;
export type HeatmapKind = (typeof HEATMAP_KINDS)[number];

export const heatmapQuerySchema = z
  .object({
    projectId: z.string().min(1).max(64),
    route: z.string().min(1).max(512),
    viewport: z.enum(VIEWPORT_CLASSES).default('desktop'),
    kind: z.enum(HEATMAP_KINDS).default('click'),
    from: z.coerce.number().int().nonnegative(),
    to: z.coerce.number().int().positive(),
  })
  .refine((v) => v.to > v.from, { message: 'Range must be positive', path: ['to'] });
export type HeatmapQuery = z.infer<typeof heatmapQuerySchema>;

export interface HeatmapCell {
  /** Column 0 to 49. */
  x: number;
  /** Row; multiply by HEATMAP_ROW_PX for the document y. */
  y: number;
  count: number;
}

export interface ScrollBand {
  /** Depth reached, in steps of 10 percent: 10, 20 ... 100. */
  pct: number;
  /** Share of page views that scrolled at least this far, 0 to 1. */
  reached: number;
}

export interface HeatmapSnapshot {
  sessionId: string;
  /** Server time of a pageview of this route inside the recording. Seek a little after it. */
  ts: number;
  /** The viewport the recording was made with. */
  viewportW: number | null;
}

export interface Heatmap {
  route: string;
  viewport: ViewportClass;
  kind: HeatmapKind;
  /** Page views that reported (the denominator for scroll, context for the others). */
  pages: number;
  cells: HeatmapCell[];
  maxCount: number;
  scroll: ScrollBand[];
  /** A recent recording of this route at this viewport class to draw on, or null. */
  snapshot: HeatmapSnapshot | null;
}
