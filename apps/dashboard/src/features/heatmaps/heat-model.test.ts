import { describe, expect, it } from 'vite-plus/test';
import { cellRects, heightForCells, iframeScrollFor, rgbOf, scrollRects } from './heat-model.ts';

describe('cellRects', () => {
  it('places cells on the 2 percent by 50 px grid with sqrt intensity', () => {
    const r = cellRects(
      [
        { x: 0, y: 0, count: 100 },
        { x: 49, y: 3, count: 1 },
      ],
      100,
      1000,
    );
    expect(r[0]).toEqual({ x: 0, y: 0, w: 20, h: 50, alpha: 0.85 });
    expect(r[1]!.x).toBe(980);
    expect(r[1]!.y).toBe(150);
    expect(r[1]!.alpha).toBeCloseTo(0.12 + 0.073);
  });
  it('draws nothing with no data', () => {
    expect(cellRects([], 0, 1000)).toEqual([]);
  });
});

describe('heightForCells', () => {
  it('fits the lowest cell, never below the minimum', () => {
    expect(heightForCells([{ x: 0, y: 40, count: 1 }], 900)).toBe(2100);
    expect(heightForCells([], 900)).toBe(900);
  });
});

describe('scrollRects', () => {
  it('shades a band by the share that never reached it', () => {
    const r = scrollRects(
      [
        { pct: 10, reached: 1 },
        { pct: 100, reached: 0.25 },
      ],
      1000,
      5000,
    );
    expect(r[0]).toMatchObject({ y: 0, h: 500, alpha: 0 });
    expect(r[1]).toMatchObject({ y: 4500, h: 500 });
    expect(r[1]!.alpha).toBeCloseTo(0.6);
  });
});

describe('rgbOf', () => {
  it('parses long and short hex and falls back on junk', () => {
    expect(rgbOf('#f2641a')).toBe('242, 100, 26');
    expect(rgbOf(' #fff ')).toBe('255, 255, 255');
    expect(rgbOf('oops')).toBe('242, 100, 26');
  });
});

describe('iframeScrollFor', () => {
  it('stays at the top until the stage reaches the top of the scroller', () => {
    expect(iframeScrollFor(-200, 1, 5000, 900)).toBe(0);
    expect(iframeScrollFor(0, 1, 5000, 900)).toBe(0);
  });
  it('turns scaled px into document px', () => {
    expect(iframeScrollFor(300, 0.5, 5000, 900)).toBe(600);
  });
  it('stops when the last screen of the page is showing', () => {
    expect(iframeScrollFor(99_999, 1, 5000, 900)).toBe(4100);
  });
  it('never scrolls a page shorter than the viewport or with no scale', () => {
    expect(iframeScrollFor(500, 1, 600, 900)).toBe(0);
    expect(iframeScrollFor(500, 0, 5000, 900)).toBe(0);
  });
});
