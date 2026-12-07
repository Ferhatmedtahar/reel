import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: ['src/main.ts', 'src/seed/cli.ts'],
    format: 'esm',
    platform: 'node',
    target: 'node22',
    outDir: 'dist',
    clean: true,
    // Workspace packages ship TypeScript source, so they must be bundled in.
    deps: { alwaysBundle: ['@app/shared'] },
  },
});
