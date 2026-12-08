import { defineConfig } from 'vite-plus';

// One ES module per entry, platform-neutral: the same file runs on Node, the edge runtime, Lambda and Workers.
export default defineConfig({
  pack: [
    {
      entry: { index: 'src/index.ts', next: 'src/next.ts' },
      format: 'esm',
      platform: 'neutral',
      target: 'es2022',
      outDir: 'dist',
      clean: true,
      dts: true,
    },
  ],
});
