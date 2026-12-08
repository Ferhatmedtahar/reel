import { uuid } from './ids.ts';
import type { Store } from './storage.ts';

const NAME = '_app_sid';
export const IDLE_MS = 30 * 60_000;
export const MAX_SESSION_MS = 24 * 3_600_000;

interface State {
  id: string;
  /** started at */
  s: number;
  /** last activity */
  l: number;
}

/**
 * A session rotates after 30 minutes without activity or 24 hours in total (brief section 5).
 * It lives in storage, so two tabs of the same site share one session.
 */
export function createSessionManager(store: Store, now: () => number = Date.now) {
  const read = (): State | null => {
    try {
      const raw = store.get(NAME);
      return raw ? (JSON.parse(raw) as State) : null;
    } catch {
      return null;
    }
  };
  return {
    /** Records activity and returns the current session id, starting a new session if needed. */
    touch(): string {
      const t = now();
      let s = read();
      if (!s || t - s.l > IDLE_MS || t - s.s > MAX_SESSION_MS) s = { id: uuid(), s: t, l: t };
      else s.l = t;
      store.set(NAME, JSON.stringify(s));
      return s.id;
    },
    /** The live session id without counting as activity, or null when it has expired. */
    peek(): string | null {
      const t = now();
      const s = read();
      return s && t - s.l <= IDLE_MS && t - s.s <= MAX_SESSION_MS ? s.id : null;
    },
    clear(): void {
      store.remove(NAME);
    },
  };
}
