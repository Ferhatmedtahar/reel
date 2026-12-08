// Zero dependencies: the SDK imports this file directly (`@app/shared/grid`).

/**
 * Heatmap grid (brief section 10): x in 2 percent columns of the document width (0 to 49), y in 50 px rows
 * of the document height. The SDK buckets, the server sums. Coordinates are document-relative.
 */
export const HEATMAP_COLUMNS = 50;
export const HEATMAP_ROW_PX = 50;
/** 2000 rows of 50 px = a 100 000 px tall page. Anything below is not counted. */
export const HEATMAP_MAX_ROWS = 2000;
/** Most cells one page summary may carry, per kind. */
export const HEATMAP_MAX_CELLS = 150;
/** A page summary carries two cell lists and hover selectors, so it may be larger than other events. */
export const SUMMARY_MAX_PROPS_BYTES = 16 * 1024;

export const VIEWPORT_CLASSES = ['mobile', 'tablet', 'desktop'] as const;
export type ViewportClass = (typeof VIEWPORT_CLASSES)[number];

/** Mobile under 768 px, tablet under 1024 px, desktop otherwise. Unknown width counts as desktop. */
export function viewportClass(width: number | null | undefined): ViewportClass {
  if (!width || width <= 0) return 'desktop';
  if (width < 768) return 'mobile';
  if (width < 1024) return 'tablet';
  return 'desktop';
}
