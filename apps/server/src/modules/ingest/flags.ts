import type { SessionFlag } from '@app/shared';

/** The slice of a session's events that the pattern flags need. */
export interface FlagInput {
  rageClicks: number;
  deadClicks: number;
  /** pageview, click and error events in time order. */
  trail: { type: string; ts: number; route: string | null }[];
  summaries: { form_abandon?: unknown; long_idle_click?: unknown }[];
}

/** A to B and straight back to A within this long is a U-turn: the visitor did not find what they wanted. */
export const U_TURN_MS = 5000;

/** Pure: which patterns this session shows. Called whenever new events land. */
export function computeFlags(i: FlagInput): SessionFlag[] {
  const flags: SessionFlag[] = [];
  if (i.rageClicks > 0) flags.push('rage_clicks');
  if (i.deadClicks > 0) flags.push('dead_clicks');

  // The last thing that happened was an error: nothing was clicked or opened after it.
  let lastError = -1;
  let lastAction = -1;
  for (const e of i.trail) {
    if (e.type === 'error') lastError = Math.max(lastError, e.ts);
    else lastAction = Math.max(lastAction, e.ts);
  }
  if (lastError >= 0 && lastError >= lastAction) flags.push('error_then_leave');

  const views = i.trail.filter((e) => e.type === 'pageview' && e.route);
  for (let n = 2; n < views.length; n++) {
    const [a, b, c] = [views[n - 2]!, views[n - 1]!, views[n]!];
    if (a.route === c.route && a.route !== b.route && c.ts - b.ts <= U_TURN_MS) {
      flags.push('u_turn');
      break;
    }
  }

  if (i.summaries.some((s) => s.form_abandon === true)) flags.push('form_abandon');
  if (i.summaries.some((s) => s.long_idle_click === true)) flags.push('long_idle_then_click');
  return flags;
}
