import { defineProvider } from '../../core/index.ts';
import { LoggerProvider } from '../../common/logger.ts';
import { PrivacyService } from './privacy.service.ts';

const DAY = 86_400_000;
/** First pass a minute after boot, then once a day. Both timers are unref'd: they never keep the process alive. */
const FIRST_RUN_MS = 60_000;

/** Runs retention on a timer. Built at boot (the controller injects it), stopped on shutdown. */
export const RetentionJob = defineProvider('RetentionJob', (inject) => {
  const privacy = inject(PrivacyService);
  const logger = inject(LoggerProvider);

  // A pass that is still running when the next timer fires is skipped, never run twice at once.
  let running = false;
  const run = async (): Promise<void> => {
    if (running) return;
    running = true;
    try {
      const result = await privacy.runRetention(Date.now());
      logger.info({ retention: result }, 'retention pass done');
    } catch (err) {
      logger.error({ err }, 'retention pass failed');
    } finally {
      running = false;
    }
  };

  const first = setTimeout(() => void run(), FIRST_RUN_MS);
  const daily = setInterval(() => void run(), DAY);
  first.unref();
  daily.unref();

  return {
    run,
    onShutdown() {
      clearTimeout(first);
      clearInterval(daily);
    },
  };
});
