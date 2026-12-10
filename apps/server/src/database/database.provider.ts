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
  /**
   * Refreshes the query planner's statistics (SQLite's recommended `PRAGMA optimize`). Cheap: it only
   * analyzes what changed and is capped by `analysis_limit`. Without it the planner can pick the wrong
   * events index and scan every row in a range.
   */
  optimize(): void;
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
  sqlite.pragma('analysis_limit = 400');
  // 0x10002: also analyze tables that have never been analyzed, which a fresh or upgraded database needs.
  sqlite.pragma('optimize = 0x10002');

  return {
    db,
    sqlite,
    optimize() {
      sqlite.pragma('optimize');
    },
    onShutdown() {
      sqlite.close();
    },
  };
});
