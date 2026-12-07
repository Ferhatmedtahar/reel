import { ConfigModule } from '../config/config.module.ts';
import { ConfigError } from '../config/config.ts';
import { createApplication, defineModule } from '../core/index.ts';
import { DatabaseModule } from '../database/database.module.ts';
import { Db } from '../database/database.provider.ts';
import { seedDatabase } from './seed.ts';

// Same env as the server (DATA_DIR, PUBLIC_URL, ...). Run: pnpm --filter @app/server seed
try {
  const { container } = createApplication(
    defineModule({ name: 'SeedModule', imports: [ConfigModule, DatabaseModule] }),
  );
  const result = seedDatabase(container.inject(Db));
  console.log(
    `Seeded project ${result.projectId}: ${result.visitors} visitors, ${result.sessions} sessions, ${result.events} events`,
  );
  await container.close();
} catch (err) {
  if (err instanceof ConfigError) {
    console.error(err.message);
    process.exit(1);
  }
  throw err;
}
