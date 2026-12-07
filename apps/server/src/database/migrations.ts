import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Database as Sqlite } from 'better-sqlite3';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';

/** Finds `drizzle/` next to the app: apps/server/drizzle in the repo, /app/drizzle in the image. */
export function findMigrationsDir(from: string = import.meta.dirname): string {
  let dir = from;
  for (;;) {
    const candidate = join(dir, 'drizzle');
    if (existsSync(join(candidate, 'meta', '_journal.json'))) return candidate;
    const parent = dirname(dir);
    if (parent === dir)
      throw new Error(`Could not find the drizzle/ migrations folder above ${from}`);
    dir = parent;
  }
}

function knownMigrationCount(dir: string): number {
  const journal = JSON.parse(readFileSync(join(dir, 'meta', '_journal.json'), 'utf8')) as {
    entries: unknown[];
  };
  return journal.entries.length;
}

function appliedMigrationCount(sqlite: Sqlite): number {
  const table = sqlite
    .prepare(
      "select name from sqlite_master where type = 'table' and name = '__drizzle_migrations'",
    )
    .get();
  if (!table) return 0;
  return (sqlite.prepare('select count(*) as n from __drizzle_migrations').get() as { n: number })
    .n;
}

/**
 * Forward-only. Runs pending migrations in one transaction. Refuses to start when the database has
 * more migrations than this build knows (it was written by a newer version).
 */
export function runMigrations(
  db: BetterSQLite3Database<Record<string, unknown>>,
  sqlite: Sqlite,
  dir: string,
) {
  const known = knownMigrationCount(dir);
  const applied = appliedMigrationCount(sqlite);
  if (applied > known) {
    throw new Error(
      `Database has ${applied} migrations but this version only knows ${known}. ` +
        'It was created by a newer version. Upgrade the app or restore an older backup.',
    );
  }
  migrate(db, { migrationsFolder: dir });
}
