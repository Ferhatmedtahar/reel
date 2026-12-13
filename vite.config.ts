import { defineConfig } from 'vite-plus';

export default defineConfig({
  test: {
    include: ['apps/*/src/**/*.test.ts', 'apps/*/src/**/*.test.tsx', 'packages/*/src/**/*.test.ts'],
  },
  // Runs on staged files in the pre-commit hook (.vite-hooks/pre-commit).
  staged: {
    '*.{ts,tsx,js,mjs,cjs}': ['vp lint --fix', 'vp fmt'],
    '*.{json,md,css,yml,yaml}': 'vp fmt',
  },
  lint: {
    ignorePatterns: [
      '**/dist/**',
      '**/node_modules/**',
      '**/drizzle/**',
      'docs/**',
      '.claude/**',
      '.agents/**',
    ],
  },
  fmt: {
    semi: true,
    singleQuote: true,
    printWidth: 100,
    ignorePatterns: [
      '**/dist/**',
      '**/node_modules/**',
      '**/drizzle/**',
      'docs/**',
      '.claude/**',
      '.agents/**',
      '.mcp.json',
      'AGENTS.md',
      'CLAUDE.md',
      'REVIEW.md',
      'BRIEF.md',
      'pnpm-lock.yaml',
    ],
  },
});
