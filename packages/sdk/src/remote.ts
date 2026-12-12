import type { RecordingConfig as FullConfig } from '@app/shared';
import type { Store } from './storage.ts';

/** What a browser needs. Retention is a server matter and is ignored here. */
export type RecordingConfig = Omit<FullConfig, 'retention'>;

/**
 * Recording settings the dashboard serves at `GET /v1/config`. Type-only import: the real schema (and zod)
 * stays out of the browser bundle, so the defaults are repeated here. `remote.test.ts` keeps both in step.
 */
export const DEFAULT_REMOTE: RecordingConfig = {
  recordSessions: true,
  consoleLogs: { enabled: true, levels: ['error', 'warn'] },
  canvas: { enabled: false, fps: 4 },
  conditions: {
    sampleRate: 1,
    minDurationSeconds: 0,
    urlAllow: [],
    urlBlock: [],
    eventTriggers: [],
    maxSessionMinutes: 60,
  },
  privacy: { maskAllInputs: true, maskAllText: false, maskSelectors: [], blockSelectors: [] },
  network: {
    timings: true,
    ignoreUrls: [],
    headers: false,
    requestBody: false,
    responseBody: false,
  },
};

export const CONFIG_KEY = '_app_cfg';
const CONFIG_TIMEOUT_MS = 2500;

/** Fills anything missing (an older cached copy, a newer server) from the defaults, group by group. */
export function withDefaults(raw: unknown): RecordingConfig {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<RecordingConfig>;
  const d = DEFAULT_REMOTE;
  return {
    recordSessions: r.recordSessions ?? d.recordSessions,
    consoleLogs: { ...d.consoleLogs, ...r.consoleLogs },
    canvas: { ...d.canvas, ...r.canvas },
    conditions: { ...d.conditions, ...r.conditions },
    privacy: { ...d.privacy, ...r.privacy },
    network: { ...d.network, ...r.network },
  };
}

/** The copy saved by the last page load, so a page can start recording at once with the right settings. */
export function cachedConfig(store: Store): RecordingConfig {
  try {
    const raw = store.get(CONFIG_KEY);
    return withDefaults(raw ? JSON.parse(raw) : null);
  } catch {
    return DEFAULT_REMOTE;
  }
}

/** Reads fresh settings. Null on any failure: the caller keeps the cached copy. Never throws. */
export async function fetchConfig(host: string, key: string): Promise<RecordingConfig | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), CONFIG_TIMEOUT_MS);
    try {
      const res = await globalThis.fetch(
        `${host.replace(/\/+$/, '')}/v1/config?key=${encodeURIComponent(key)}`,
        { credentials: 'omit', mode: 'cors', signal: ctrl.signal },
      );
      return res.ok ? withDefaults(await res.json()) : null;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

/** True when the URL contains one of the patterns. `*` stands for any characters. */
export function matchesUrl(patterns: readonly string[], url: string): boolean {
  return patterns.some((p) => {
    if (!p.includes('*')) return url.includes(p);
    const re = p
      .split('*')
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*');
    return new RegExp(re).test(url);
  });
}
