import { serve } from '@hono/node-server';
import { tuneHttpServer } from './common/http-server.ts';
import { LoggerProvider } from './common/logger.ts';
import { Config, ConfigError, loadConfig } from './config/config.ts';
import { createServer } from './create-server.ts';

function main() {
  try {
    loadConfig(process.env);
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(err.message);
      process.exit(1);
    }
    throw err;
  }

  const { app, container } = createServer();
  const config = container.inject(Config);
  const logger = container.inject(LoggerProvider);

  const server = serve({ fetch: app.fetch, port: config.PORT }, (info) => {
    logger.info({ port: info.port }, 'listening');
  });
  tuneHttpServer(server as unknown as Parameters<typeof tuneHttpServer>[0]);

  let closing = false;
  const shutdown = (signal: string) => {
    if (closing) return;
    closing = true;
    logger.info({ signal }, 'shutting down');
    // Stop accepting, let in-flight requests finish, then run provider shutdown hooks (flush queues).
    server.close(() => {
      container.close().then(
        () => process.exit(0),
        (err) => {
          logger.error({ err }, 'shutdown failed');
          process.exit(1);
        },
      );
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main();
