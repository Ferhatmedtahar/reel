import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite-plus';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // The API lives in apps/server. Same-origin in production, proxied in dev.
    proxy: {
      '/api': 'http://localhost:3000',
      '/health': 'http://localhost:3000',
      // The SDK script and its ingest endpoint, so the demo site can be tried against `vp dev`.
      '/sdk.js': 'http://localhost:3000',
      '/sdk-replay.js': 'http://localhost:3000',
      '/v1': 'http://localhost:3000',
      // MCP and its OAuth endpoints. `/authorize` (the consent screen) stays with the dashboard.
      '/mcp': 'http://localhost:3000',
      '/oauth': 'http://localhost:3000',
      '/.well-known': 'http://localhost:3000',
    },
  },
  build: { outDir: 'dist', sourcemap: false },
});
