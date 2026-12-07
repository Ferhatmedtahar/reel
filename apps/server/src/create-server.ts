import { relative, resolve, join } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { AppModule } from './app.module.ts';
import { createExceptionFilter, notFoundHandler } from './common/exception-filter.ts';
import { LoggerProvider } from './common/logger.ts';
import { LoggingInterceptor } from './common/logging.interceptor.ts';
import { Config } from './config/config.ts';
import { createApplication, type Application, type BootstrapOptions } from './core/index.ts';

const securityHeaders = secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'"],
    imgSrc: ["'self'", 'data:'],
    connectSrc: ["'self'"],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    frameAncestors: ["'none'"],
  },
});

/** Builds the whole app. No sockets are opened here, so tests can call `app.request(...)`. */
export function createServer(options: BootstrapOptions = {}): Application {
  const application = createApplication(AppModule, {
    globalInterceptors: [LoggingInterceptor],
    beforeRoutes: (app) => app.use('*', securityHeaders),
    ...options,
  });
  const { app, container } = application;
  const config = container.inject(Config);

  app.onError(createExceptionFilter(container.inject(LoggerProvider)));
  app.notFound(notFoundHandler);
  withDashboard(app, config.PUBLIC_DIR);
  return application;
}

function withDashboard(app: Hono, publicDir: string) {
  const root = relative(process.cwd(), resolve(publicDir)) || '.';
  const index = join(root, 'index.html');

  app.all('/api/*', notFoundHandler);
  app.use('*', serveStatic({ root }));
  app.get('*', serveStatic({ path: index }));
}
