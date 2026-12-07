import { defineConfig } from 'drizzle-kit';

// Generate a new migration after editing schema.ts:  pnpm --filter @app/server db:generate
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/database/schema.ts',
  out: './drizzle',
});
