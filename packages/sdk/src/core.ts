import { Client } from './client.ts';
import type { ReplayLoader } from './client.ts';
import type { InitOptions, Props } from './types.ts';

export type { InitOptions, Props, ReplayOptions } from './types.ts';

let client: Client | null = null;
let debug = false;
let replayLoader: ReplayLoader | undefined;

/**
 * How the recorder gets loaded. The bundler build uses a dynamic import; the script-tag build injects a second
 * script. Each entry point registers its own, so neither pulls rrweb into the core bundle.
 */
export function setReplayLoader(loader: ReplayLoader): void {
  replayLoader = loader;
}

/** Every public function is wrapped: the SDK must never throw into the host app (brief section 5). */
function safe<A extends unknown[]>(fn: (...args: A) => void): (...args: A) => void {
  return (...args) => {
    try {
      fn(...args);
    } catch (e) {
      if (debug) console.debug('[app]', 'error inside the SDK', e);
    }
  };
}

/** Start tracking. Call once, after consent if you need it. A second call is ignored. */
export const init = safe((options: InitOptions) => {
  debug = !!options.debug;
  if (client || typeof window === 'undefined' || !options.key || !options.host) return;
  client = new Client(options, replayLoader);
  client.start();
});

/** Tie everything this browser did so far, and does next, to a user id. */
export const identify = safe((userId: string, traits?: Props) => client?.identify(userId, traits));

/** Record a custom event, e.g. `track('checkout_started', { items: 3 })`. Never pass personal data. */
export const track = safe((name: string, props?: Props) => client?.track(name, props));

/** Report an error you caught yourself. */
export const captureException = safe((error: unknown, extra?: Props) =>
  client?.captureException(error, extra),
);

/** Forget the user and start a new anonymous identity. Call on logout. */
export const reset = safe(() => client?.reset());

/** Stop everything and delete the stored ids. Persists across visits until `optIn()`. */
export const optOut = safe(() => client?.optOut());

export const optIn = safe(() => client?.optIn());

/** Send queued events now. */
export const flush = (): Promise<void> => client?.flush().catch(() => {}) ?? Promise.resolve();

/** Stop tracking and remove every listener. Mostly for tests and hot reload. */
export const shutdown = safe(() => {
  client?.stop();
  client = null;
});
