import { defineConfig } from 'vite-plus';

// Two outputs: an ES module for bundlers (`import { init } from '@app/web'`) and a minified IIFE that
// the server hands out as /sdk.js for the one-script-tag install. The recorder is a third file, loaded lazily.
const shared = {
  platform: 'browser',
  target: 'es2020',
  minify: true,
  // @app/shared ships TypeScript source and must be bundled in.
  deps: { alwaysBundle: ['@app/shared'] },
} as const;

export default defineConfig({
  pack: [
    {
      ...shared,
      entry: { index: 'src/index.ts', auto: 'src/auto.ts', next: 'src/next.ts' },
      format: 'esm',
      outDir: 'dist',
      clean: true,
      dts: true,
    },
    {
      ...shared,
      entry: { sdk: 'src/script.ts' },
      format: 'iife',
      globalName: 'AppWeb',
      outDir: 'dist',
      clean: false,
    },
    {
      // The setup command, served as /setup.js and run with `node -`: one dependency-free CommonJS file.
      platform: 'node',
      target: 'node18',
      minify: false,
      entry: { setup: 'src/setup.ts' },
      format: 'cjs',
      outDir: 'dist',
      clean: false,
    },
    {
      // The recorder (rrweb). Loaded on demand by the script-tag build, served as /sdk-replay.js.
      ...shared,
      entry: { replay: 'src/replay-entry.ts' },
      format: 'iife',
      globalName: 'AppWebReplay',
      outDir: 'dist',
      clean: false,
      deps: { alwaysBundle: ['@app/shared', '@rrweb/record'] },
    },
  ],
});
