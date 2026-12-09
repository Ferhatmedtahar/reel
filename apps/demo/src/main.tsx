import * as analytics from '@app/web';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './app.tsx';
import { loadConfig, sdkOptions } from './config.ts';

// Start the SDK before React renders, the way a real site would.
const loaded = loadConfig();
if (loaded) {
  analytics.init({
    key: loaded.config.key,
    host: loaded.config.host,
    ...sdkOptions(),
    // Turn /products/42 into /products/:id so every product counts as one route.
    routeResolver: (url) => new URL(url).pathname.replace(/\/\d+(?=\/|$)/g, '/:id'),
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App connection={loaded} />
    </BrowserRouter>
  </StrictMode>,
);
