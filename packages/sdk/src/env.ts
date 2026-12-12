// index.ts registers the lazy recorder loader, so go through it and not core.ts.
import { init, type ReplayOptions } from './index.ts';

/**
 * Reads the project key from the build environment and starts tracking. The names are written out in full on
 * purpose: Next.js only inlines `process.env.NEXT_PUBLIC_...` when the whole name appears in the code, so a
 * lookup by variable would find nothing in the browser. Each read is wrapped because `process` does not exist
 * in a plain browser build (Vite), where the explicit `init({ key: import.meta.env... })` is used instead.
 *
 *   NEXT_PUBLIC_REPLAY_KEY    pk_...                             required
 *   NEXT_PUBLIC_REPLAY_HOST   https://analytics.example.com      required
 *   NEXT_PUBLIC_REPLAY_SAMPLE 0.25                               optional share of sessions to record
 */
function read(name: 'key' | 'host' | 'sample'): string | undefined {
  try {
    if (name === 'key') return process.env.NEXT_PUBLIC_REPLAY_KEY;
    if (name === 'host') return process.env.NEXT_PUBLIC_REPLAY_HOST;
    return process.env.NEXT_PUBLIC_REPLAY_SAMPLE;
  } catch {
    return undefined;
  }
}

export function initFromEnv(): void {
  const key = read('key');
  const host = read('host');
  if (!key || !host) return;
  const sample = Number(read('sample'));
  const replay: ReplayOptions =
    Number.isFinite(sample) && read('sample') ? { sampleRate: sample } : {};
  init({ key, host, replay });
}
