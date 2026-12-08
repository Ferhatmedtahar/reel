import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite-plus';

// A tiny shop used to try the SDK by hand and in end-to-end tests. Not shipped in the Docker image.
export default defineConfig({
  plugins: [
    react(),
    {
      // Two fake endpoints so the demo can show a good and a failing same-origin request.
      name: 'demo-api',
      configureServer(server) {
        server.middlewares.use('/api/demo/ok', (_req, res) => {
          res.setHeader('content-type', 'application/json');
          res.end('{"ok":true}');
        });
        server.middlewares.use('/api/demo/fail', (_req, res) => {
          res.statusCode = 500;
          res.setHeader('content-type', 'application/json');
          res.end('{"error":"demo failure"}');
        });
      },
    },
  ],
  build: { outDir: 'dist', sourcemap: false },
});
