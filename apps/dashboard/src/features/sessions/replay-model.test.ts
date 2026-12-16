import { describe, expect, it } from 'vite-plus/test';
import {
  clock,
  initialSeek,
  mergeChunks,
  neighbourError,
  seekTargetFor,
  toMarkers,
  type Marker,
} from './replay-model.ts';

const ev = (timestamp: number) => ({ type: 3, timestamp });
const q = (s: string) => new URLSearchParams(s);

describe('mergeChunks', () => {
  it('joins chunks in time order and keeps equal timestamps in arrival order', () => {
    const a = { ...ev(10), data: 'a' };
    const b = { ...ev(10), data: 'b' };
    expect(
      mergeChunks([
        [ev(30), a],
        [ev(20), b],
      ]).map((e) => e.timestamp),
    ).toEqual([10, 10, 20, 30]);
    expect(mergeChunks([[a], [b]]).map((e) => e.data)).toEqual(['a', 'b']);
  });
});

describe('initialSeek', () => {
  it('starts at 0 with no link parameters', () => {
    expect(initialSeek(q(''), 1000, 60_000)).toBe(0);
  });
  it('?t is an exact offset, clamped to the recording', () => {
    expect(initialSeek(q('t=12000'), 1000, 60_000)).toBe(12_000);
    expect(initialSeek(q('t=999999'), 1000, 60_000)).toBe(60_000);
    expect(initialSeek(q('t=abc'), 1000, 60_000)).toBe(0);
  });
  it('?at is an error time: lands two seconds before it', () => {
    expect(initialSeek(q('at=11000'), 1000, 60_000)).toBe(8000);
    expect(initialSeek(q('at=1500'), 1000, 60_000)).toBe(0);
    expect(initialSeek(q('at=11000'), null, 60_000)).toBe(0);
  });
  it('?t wins over ?at', () => {
    expect(initialSeek(q('t=500&at=11000'), 1000, 60_000)).toBe(500);
  });
});

describe('markers', () => {
  const items = [
    { id: 'p', kind: 'pageview' as const, ts: 900, label: '/', issueId: null },
    { id: 'e', kind: 'error' as const, ts: 11_000, label: 'boom', issueId: 'i1' },
    { id: 'late', kind: 'request' as const, ts: 999_000, label: 'x', issueId: null },
  ];
  it('places items by offset, clamps early ones, drops ones after the recording, adds marks', () => {
    const m = toMarkers(items, [{ id: 'm1', offsetMs: 5000, note: 'look' }], 1000, 60_000);
    expect(m.map((x) => [x.id, x.offsetMs])).toEqual([
      ['p', 0],
      ['m1', 5000],
      ['e', 10_000],
    ]);
    expect(m[1]!.kind).toBe('mark');
  });
  it('without a recording keeps every item, timed from the first one, and the marks', () => {
    const m = toMarkers(items, [{ id: 'm1', offsetMs: 5000, note: 'look' }], null, 0);
    expect(m.map((x) => [x.id, x.offsetMs])).toEqual([
      ['p', 0],
      ['m1', 5000],
      ['e', 10_100],
      ['late', 998_100],
    ]);
  });
  it('without a recording and without items, only marks remain', () => {
    expect(toMarkers([], [], null, 0)).toEqual([]);
  });
  it('seeks two seconds before an error and exactly to anything else', () => {
    const base = { id: 'x', label: '', issueId: null };
    expect(seekTargetFor({ ...base, kind: 'error', offsetMs: 10_000 }, 2000)).toBe(8000);
    expect(seekTargetFor({ ...base, kind: 'error', offsetMs: 500 }, 2000)).toBe(0);
    expect(seekTargetFor({ ...base, kind: 'request', offsetMs: 10_000 }, 2000)).toBe(10_000);
  });
});

describe('neighbourError (j and k)', () => {
  const m = (offsetMs: number): Marker => ({
    id: String(offsetMs),
    kind: 'error',
    offsetMs,
    label: '',
    issueId: null,
  });
  const markers = [m(1000), m(5000), m(9000), { ...m(7000), kind: 'request' as const }];
  it('finds the next and previous error, skipping other kinds', () => {
    expect(neighbourError(markers, 0, 1)?.offsetMs).toBe(1000);
    expect(neighbourError(markers, 1000, 1)?.offsetMs).toBe(5000);
    expect(neighbourError(markers, 5000, 1)?.offsetMs).toBe(9000);
    expect(neighbourError(markers, 9000, 1)).toBeUndefined();
    expect(neighbourError(markers, 9000, -1)?.offsetMs).toBe(5000);
    expect(neighbourError(markers, 1000, -1)).toBeUndefined();
  });
});

describe('clock', () => {
  it('formats m:ss and h:mm:ss', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(65_000)).toBe('1:05');
    expect(clock(3_725_000)).toBe('1:02:05');
    expect(clock(-5)).toBe('0:00');
  });
});
