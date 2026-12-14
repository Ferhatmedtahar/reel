import {
  HEATMAP_COLUMNS,
  HEATMAP_ROW_PX,
  type HeatmapCell,
  type ScrollBand,
  type ViewportClass,
} from '@app/shared';

/** Width to draw at when there is no recording to take it from. */
export const NOMINAL_WIDTH: Record<ViewportClass, number> = {
  mobile: 390,
  tablet: 820,
  desktop: 1280,
};

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  /** 0 to 1. */
  alpha: number;
}

/**
 * One rectangle per cell. Square-root scaling so a few very hot cells do not wash every other cell out;
 * a floor keeps single clicks visible.
 */
export function cellRects(cells: HeatmapCell[], maxCount: number, docWidth: number): Rect[] {
  if (maxCount <= 0 || docWidth <= 0) return [];
  const w = docWidth / HEATMAP_COLUMNS;
  return cells.map((c) => ({
    x: c.x * w,
    y: c.y * HEATMAP_ROW_PX,
    w,
    h: HEATMAP_ROW_PX,
    alpha: Math.min(0.85, 0.12 + 0.73 * Math.sqrt(c.count / maxCount)),
  }));
}

/** How tall the page must be to show every cell, with a little room below. */
export function heightForCells(cells: HeatmapCell[], minHeight: number): number {
  const lastRow = cells.reduce((m, c) => Math.max(m, c.y), 0);
  return Math.max(minHeight, (lastRow + 2) * HEATMAP_ROW_PX);
}

/**
 * Scroll map: the page cut into ten bands. A band is shaded by how many page views did NOT reach it, so the
 * part few people see is the darkest.
 */
export function scrollRects(
  bands: ScrollBand[],
  docWidth: number,
  docHeight: number,
): (Rect & { reached: number; pct: number })[] {
  return bands.map((b) => {
    const top = ((b.pct - 10) / 100) * docHeight;
    return {
      x: 0,
      y: top,
      w: docWidth,
      h: docHeight / 10,
      alpha: Math.min(0.8, (1 - b.reached) * 0.8),
      reached: b.reached,
      pct: b.pct,
    };
  });
}

/** `#rrggbb` (or `#rgb`) to `r, g, b`, for canvas fills with alpha. Falls back to the light accent. */
export function rgbOf(hex: string): string {
  const h = hex.trim().replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  if (!/^[0-9a-f]{6}$/i.test(full)) return '242, 100, 26';
  const n = parseInt(full, 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

/**
 * Document y to scroll the backdrop to. `passed` is how many scaled px the stage top has moved above the top of
 * its scroll container. Clamped so the last screen of the page stays in view.
 */
export function iframeScrollFor(
  passed: number,
  scale: number,
  docHeight: number,
  viewportHeight: number,
): number {
  if (scale <= 0) return 0;
  const max = Math.max(0, docHeight - viewportHeight);
  return Math.min(max, Math.max(0, passed / scale));
}
