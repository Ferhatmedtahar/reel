import { describe, expect, it } from 'vite-plus/test';
import {
  bucketLabel,
  formatDuration,
  formatPercent,
  formatRelative,
  personName,
} from './format.ts';

describe('formatDuration', () => {
  it.each([
    [0, '0s'],
    [45_000, '45s'],
    [192_000, '3m 12s'],
    [7_500_000, '2h 5m'],
  ])('%i ms is %s', (ms, expected) => expect(formatDuration(ms)).toBe(expected));
});

describe('formatRelative', () => {
  const now = Date.UTC(2026, 11, 7, 12, 0, 0);
  it.each([
    [now - 5_000, 'just now'],
    [now - 5 * 60_000, '5 min ago'],
    [now - 3 * 3_600_000, '3 h ago'],
    [now - 2 * 86_400_000, '2 d ago'],
  ])('%i is %s', (ts, expected) => expect(formatRelative(ts, now)).toBe(expected));

  it('never says "in the future" when the clocks disagree', () => {
    expect(formatRelative(now + 60_000, now)).toBe('just now');
  });
});

describe('bucketLabel', () => {
  it('reads the key as calendar parts without shifting the day', () => {
    expect(bucketLabel('2026-12-07')).toContain('7');
    expect(bucketLabel('2026-01-01')).toContain('1');
  });
  it('labels an hour', () => {
    expect(bucketLabel('2026-12-07T14')).toMatch(/2|14/);
  });
});

describe('personName', () => {
  it('prefers the user id and falls back to a short visitor label', () => {
    expect(personName({ userId: 'u-1', anonId: 'abcdef123' })).toBe('u-1');
    expect(personName({ userId: null, anonId: 'abcdef123' })).toBe('Visitor abcdef');
  });

  it('hides the id when anonymized, stably and without the raw value', () => {
    const a = personName({ userId: 'jane@example.com', anonId: 'x' }, true);
    expect(a).toMatch(/^Person [0-9a-f]{6}$/);
    expect(a).not.toContain('jane');
    expect(personName({ userId: 'jane@example.com', anonId: 'x' }, true)).toBe(a);
    expect(personName({ userId: null, anonId: 'abcdef123' }, true)).toMatch(/^Person [0-9a-f]{6}$/);
    expect(personName({ userId: 'u-2', anonId: 'x' }, true)).not.toBe(a);
  });
});

describe('formatPercent', () => {
  it('rounds, and keeps a decimal under one percent', () => {
    expect(formatPercent(0)).toBe('0%');
    expect(formatPercent(0.5)).toBe('50%');
    expect(formatPercent(1)).toBe('100%');
    expect(formatPercent(0.004)).toBe('0.4%');
  });
});
