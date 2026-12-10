import { LoggerProvider } from '../../common/logger.ts';
import { defineProvider } from '../../core/index.ts';
import { AlertsService } from './alerts.service.ts';

/** How often request failure rates are checked. Rules use 5 minute windows, so 30 s adds little delay. */
export const ALERT_TICK_MS = 30_000;

/**
 * Periodic alert checks that do not belong on the ingest path. Built at boot (the controller injects it),
 * stopped on shutdown. The timer is unref'd so it never keeps the process alive.
 */
export const AlertsScheduler = defineProvider('AlertsScheduler', (inject) => {
  const alerts = inject(AlertsService);
  const logger = inject(LoggerProvider);
  const tick = () => {
    try {
      alerts.checkPending();
    } catch (err) {
      logger.error({ err }, 'alert tick failed');
    }
  };
  const timer = setInterval(tick, ALERT_TICK_MS);
  timer.unref();
  return {
    tick,
    onShutdown() {
      clearInterval(timer);
    },
  };
});
