import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { makeHarness, type Harness } from '../testing/harness.ts';
import { findMigrationsDir } from './migrations.ts';

let h: Harness | undefined;
afterEach(async () => {
  await h?.close();
  h = undefined;
});

describe('migrations', () => {
  it('creates every table on a fresh database and sets the pragmas', () => {
    h = makeHarness();
    const { sqlite } = h.db();
    const tables = (
      sqlite.prepare("select name from sqlite_master where type='table'").all() as {
        name: string;
      }[]
    ).map((t) => t.name);
    for (const t of [
      'projects',
      'admin_users',
      'admin_sessions',
      'preferences',
      'pins',
      'tags',
      'session_tags',
      'replay_marks',
      'visitors',
      'sessions',
      'events',
    ]) {
      expect(tables).toContain(t);
    }
    expect(sqlite.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(sqlite.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(sqlite.pragma('busy_timeout', { simple: true })).toBe(5000);
    expect(sqlite.pragma('synchronous', { simple: true })).toBe(1); // NORMAL
  });

  it('booting twice on the same database is a no-op', async () => {
    h = makeHarness();
    const dir = h.dir;
    await h.container.close();
    const again = makeHarness({ dataDir: dir });
    const known = (
      JSON.parse(readFileSync(join(findMigrationsDir(), 'meta', '_journal.json'), 'utf8')) as {
        entries: unknown[];
      }
    ).entries.length;
    expect(again.db().sqlite.prepare('select count(*) n from __drizzle_migrations').get()).toEqual({
      n: known,
    });
    await again.container.close();
    h = makeHarness();
  });

  it('refuses to start on a database written by a newer version', () => {
    const dir = mkdtempSync(join(tmpdir(), 'app-newer-'));
    try {
      const sqlite = new BetterSqlite3(join(dir, 'app.db'));
      sqlite.exec(
        'create table __drizzle_migrations (id integer primary key, hash text, created_at numeric)',
      );
      for (let i = 0; i < 5; i++)
        sqlite
          .prepare('insert into __drizzle_migrations (hash, created_at) values (?, ?)')
          .run(`h${i}`, i);
      sqlite.close();
      expect(() => makeHarness({ dataDir: dir })).toThrow(/newer version/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('enforces foreign keys', () => {
    h = makeHarness();
    expect(() =>
      h!
        .db()
        .sqlite.prepare(
          "insert into sessions (id, project_id, visitor_id, started_at) values ('s','nope','nope',1)",
        )
        .run(),
    ).toThrow(/FOREIGN KEY/);
  });
});
