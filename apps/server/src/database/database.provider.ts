import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import BetterSqlite3, { type Database as Sqlite } from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { Config } from '../config/config.ts';
import { defineProvider } from '../core/index.ts';
import { findMigrationsDir, runMigrations } from './migrations.ts';
import * as schema from './schema.ts';

export type AppDb = BetterSQLite3Database<typeof schema>;

export interface DatabaseHandle {
  db: AppDb;
  sqlite: Sqlite;
  /** Called by the container on graceful shutdown. */
  onShutdown(): void;
}

/** Opens SQLite (WAL), applies pragmas, runs migrations at boot. Repos are the only consumers. */
export const Db = defineProvider<DatabaseHandle>('Db', (inject) => {
  const config = inject(Config);
  mkdirSync(config.DATA_DIR, { recursive: true });
  const sqlite = new BetterSqlite3(join(config.DATA_DIR, 'app.db'));
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');
  sqlite.pragma('synchronous = NORMAL');

  const db = drizzle(sqlite, { schema });
  runMigrations(
    db as unknown as BetterSQLite3Database<Record<string, unknown>>,
    sqlite,
    findMigrationsDir(),
  );

  return {
    db,
    sqlite,
    onShutdown() {
      sqlite.close();
    },
  };
});
