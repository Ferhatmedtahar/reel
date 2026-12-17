import { LoggerProvider } from '../../common/logger.ts';
import { defineProvider } from '../../core/index.ts';
import { AssistantService } from './assistant.service.ts';

const DAY = 86_400_000;
const FIRST_RUN_MS = 90_000;

/** Deletes old chats once a day (first pass shortly after boot). Timers are unref'd and stopped on shutdown. */
export const AssistantRetentionJob = defineProvider('AssistantRetentionJob', (inject) => {
  const assistant = inject(AssistantService);
  const logger = inject(LoggerProvider);
  const run = () => {
    try {
      const deleted = assistant.prune(Date.now());
      if (deleted > 0) logger.info({ deleted }, 'old assistant chats deleted');
    } catch (err) {
      logger.error({ err }, 'assistant chat cleanup failed');
    }
  };
  const first = setTimeout(run, FIRST_RUN_MS);
  const daily = setInterval(run, DAY);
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
