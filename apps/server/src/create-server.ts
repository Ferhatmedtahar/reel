import { relative, resolve, join } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Hono, MiddlewareHandler } from 'hono';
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
    // 'unsafe-inline' for styles only: the replay player rebuilds recorded pages with inline styles.
    styleSrc: ["'self'", "'unsafe-inline'"],
    // Images, fonts and media of the recorded site load in the replay player, from the site's own origin.
    // Scripts, connections and frames stay locked to this server. The player runs recordings in a sandbox
    // without scripts, so these can only fetch resources, never run code.
    imgSrc: ["'self'", 'data:', 'blob:', 'https:', 'http:'],
    fontSrc: ["'self'", 'data:', 'https:', 'http:'],
    mediaSrc: ["'self'", 'data:', 'blob:', 'https:', 'http:'],
    connectSrc: ["'self'"],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    frameAncestors: ["'none'"],
  },
});

const crossOriginScript: MiddlewareHandler = async (c, next) => {
  await next();
  c.header('Cross-Origin-Resource-Policy', 'cross-origin');
};

/** Builds the whole app. No sockets are opened here, so tests can call `app.request(...)`. */
export function createServer(options: BootstrapOptions = {}): Application {
  const application = createApplication(AppModule, {
    globalInterceptors: [LoggingInterceptor],
    beforeRoutes: (app) => {
      // Registered first so it runs last: customer sites load the SDK with a <script> tag from their own
      // origin, which `Cross-Origin-Resource-Policy: same-origin` would block.
      app.use('/sdk.js', crossOriginScript);
      app.use('/sdk-replay.js', crossOriginScript);
      app.use('*', securityHeaders);
    },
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
