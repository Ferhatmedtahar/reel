import { monitorEventLoopDelay } from 'node:perf_hooks';
import { LoggerProvider } from '../../common/logger.ts';
import { Config } from '../../config/config.ts';
import { defineProvider, RateLimitException, type GuardFn } from '../../core/index.ts';

/** How often the lag is sampled, and how long a client is asked to wait when the server is overloaded. */
const SAMPLE_MS = 1000;
const RESOLUTION_MS = 20;
export const SHED_RETRY_AFTER_SECONDS = 5;

export interface IngestPressure {
  /** True while the event loop is lagging past the threshold: ingest is shed so the dashboard stays usable. */
  overloaded(): boolean;
  onShutdown?(): void;
}

/**
 * Load shedding for ingest. SQLite writes are synchronous, so when more batches arrive than the server can write,
 * the event loop falls behind and everything (dashboard, alerts, timers) waits. The mean event-loop delay over the
 * last second is the honest signal for that. Past INGEST_SHED_LAG_MS, ingest answers 429 with Retry-After and the
 * SDKs back off and resend later; nothing is lost. 0 turns it off. Measured in docs/plans/013-m9-hardening.md.
 */
export const IngestPressureProvider = defineProvider<IngestPressure>('IngestPressure', (inject) => {
  const config = inject(Config);
  const logger = inject(LoggerProvider);
  const threshold = config.INGEST_SHED_LAG_MS;
  if (threshold === 0) return { overloaded: () => false };

  const histogram = monitorEventLoopDelay({ resolution: RESOLUTION_MS });
  histogram.enable();
  // Once shedding starts it holds for the Retry-After period: one-second samples alone would flap on and off,
  // and clients told to wait 5 s should find the server recovered, not overloaded again by the ones that did not.
  let shedUntil = 0;
  let logged = false;
  const timer = setInterval(() => {
    // The histogram measures timer delay including its own resolution; an idle loop reads about RESOLUTION_MS.
    // No samples yet gives NaN, which counts as no lag.
    const meanMs = histogram.count > 0 ? Math.max(0, histogram.mean / 1e6 - RESOLUTION_MS) : 0;
    histogram.reset();
    const now = Date.now();
    if (meanMs > threshold) {
      if (!logged)
        logger.warn({ lagMs: Math.round(meanMs), threshold }, 'ingest overloaded: shedding');
      logged = true;
      shedUntil = now + SHED_RETRY_AFTER_SECONDS * 1000;
    } else if (logged && now >= shedUntil) {
      logged = false;
      logger.info({ lagMs: Math.round(meanMs) }, 'ingest load back to normal');
    }
  }, SAMPLE_MS);
  timer.unref();

  return {
    overloaded: () => Date.now() < shedUntil,
    onShutdown() {
      clearInterval(timer);
      histogram.disable();
    },
  };
});

/** First guard on both ingest routes: refusing early is the whole point, before any parsing or database work. */
export const IngestPressureGuard = defineProvider<GuardFn>('IngestPressureGuard', (inject) => {
  const pressure = inject(IngestPressureProvider);
  return () => {
    if (pressure.overloaded()) throw new RateLimitException(SHED_RETRY_AFTER_SECONDS);
  };
});
