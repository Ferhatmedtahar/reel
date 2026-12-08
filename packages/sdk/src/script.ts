import {
  captureException,
  flush,
  identify,
  init,
  optIn,
  optOut,
  reset,
  setReplayLoader,
  track,
} from './core.ts';
import type { ReplayModule } from './client.ts';

/**
 * Entry point of the one-script-tag install (served by the server as /sdk.js):
 *   <script src="https://analytics.example.com/sdk.js" data-key="pk_..." defer></script>
 * The host defaults to the origin the script was loaded from. The API is available as `AppWeb`.
 * Optional: `data-replay="false"` turns recording off, `data-replay-sample="0.25"` records a quarter of sessions.
 */
export { captureException, flush, identify, init, optIn, optOut, reset, track };

try {
  const script = document.currentScript as HTMLScriptElement | null;
  const key = script?.dataset.key;
  if (script && key) {
    const host = script.dataset.host ?? new URL(script.src).origin;
    // The recorder is a second file, fetched only for sampled sessions.
    setReplayLoader(
      () =>
        new Promise<ReplayModule>((resolve, reject) => {
          const el = document.createElement('script');
          el.src = `${host.replace(/\/+$/, '')}/sdk-replay.js`;
          el.async = true;
          el.onload = () => {
            const mod = (globalThis as { AppWebReplay?: ReplayModule }).AppWebReplay;
            if (mod) resolve(mod);
            else reject(new Error('replay script did not load'));
          };
          el.onerror = () => reject(new Error('replay script failed to load'));
          document.head.appendChild(el);
        }),
    );
    const sample = Number(script.dataset.replaySample);
    init({
      key,
      host,
      debug: script.dataset.debug === 'true',
      replay:
        script.dataset.replay === 'false'
          ? false
          : Number.isFinite(sample) && script.dataset.replaySample
            ? { sampleRate: sample }
            : {},
    });
  }
} catch {
  // never throw into the host page
}
