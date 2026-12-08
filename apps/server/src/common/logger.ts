import { pino, type Logger as PinoLogger } from 'pino';
import { Config } from '../config/config.ts';
import { defineProvider } from '../core/index.ts';

export type Logger = PinoLogger;

/**
 * JSON lines for Loki or any log shipper: ISO time, `level` as text, `service` and `version` on every line.
 * Never log request bodies, headers, tokens or user ids here (see docs/privacy.md).
 */
export const LoggerProvider = defineProvider('Logger', (inject) => {
  const config = inject(Config);
  return pino({
    level: config.LOG_LEVEL,
    base: { service: config.OTEL_SERVICE_NAME, version: process.env.APP_VERSION ?? '0.0.0' },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: { level: (label) => ({ level: label }) },
  });
});
