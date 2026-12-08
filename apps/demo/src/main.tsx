import * as analytics from '@app/web';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './app.tsx';
import { loadConfig } from './config.ts';

// Start the SDK before React renders, the way a real site would.
const config = loadConfig();
if (config) {
  analytics.init({
    key: config.key,
    host: config.host,
    debug: true,
    // Turn /products/42 into /products/:id so every product counts as one route.
    routeResolver: (url) => new URL(url).pathname.replace(/\/\d+(?=\/|$)/g, '/:id'),
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App configured={config !== null} />
    </BrowserRouter>
  </StrictMode>,
);
