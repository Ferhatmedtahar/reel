import { pino, type Logger as PinoLogger } from 'pino';
import { Config } from '../config/config.ts';
import { defineProvider } from '../core/index.ts';

export type Logger = PinoLogger;

/** JSON logs. Never log request bodies, headers or user ids here (see docs/privacy.md). */
export const LoggerProvider = defineProvider('Logger', (inject) =>
  pino({ level: inject(Config).LOG_LEVEL }),
);
