import { describe, expect, it } from 'vite-plus/test';
import { computeFlags, type FlagInput } from './flags.ts';

const base: FlagInput = { rageClicks: 0, deadClicks: 0, trail: [], summaries: [] };
const pv = (ts: number, route: string) => ({ type: 'pageview', ts, route });

describe('computeFlags', () => {
  it('a calm session has none', () => {
    expect(computeFlags({ ...base, trail: [pv(1, '/'), pv(9000, '/a')] })).toEqual([]);
  });
  it('rage and dead clicks come from the counters', () => {
    expect(computeFlags({ ...base, rageClicks: 1, deadClicks: 2 })).toEqual([
      'rage_clicks',
      'dead_clicks',
    ]);
  });
  it('error_then_leave: the error is the last thing that happened', () => {
    const trail = [pv(1, '/'), { type: 'error', ts: 50, route: '/' }];
    expect(computeFlags({ ...base, trail })).toContain('error_then_leave');
    const after = [...trail, { type: 'click', ts: 60, route: '/' }];
    expect(computeFlags({ ...base, trail: after })).not.toContain('error_then_leave');
  });
  it('u_turn: A to B to A within 5 s of arriving at B', () => {
    expect(
      computeFlags({ ...base, trail: [pv(0, '/a'), pv(1000, '/b'), pv(5000, '/a')] }),
    ).toContain('u_turn');
    expect(
      computeFlags({ ...base, trail: [pv(0, '/a'), pv(1000, '/b'), pv(7000, '/a')] }),
    ).not.toContain('u_turn');
    expect(
      computeFlags({ ...base, trail: [pv(0, '/a'), pv(1000, '/b'), pv(2000, '/c')] }),
    ).not.toContain('u_turn');
  });
  it('a reload of the same page is not a u-turn', () => {
    expect(computeFlags({ ...base, trail: [pv(0, '/a'), pv(100, '/a'), pv(200, '/a')] })).toEqual(
      [],
    );
  });
  it('form_abandon and long_idle_then_click come from page summaries', () => {
    expect(
      computeFlags({ ...base, summaries: [{ form_abandon: false }, { form_abandon: true }] }),
    ).toEqual(['form_abandon']);
    expect(computeFlags({ ...base, summaries: [{ long_idle_click: true }] })).toEqual([
      'long_idle_then_click',
    ]);
  });
});
