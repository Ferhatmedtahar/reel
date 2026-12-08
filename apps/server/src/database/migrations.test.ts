import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { makeHarness, type Harness } from '../testing/harness.ts';
import { findMigrationsDir, runMigrations } from './migrations.ts';

const journalOf = (dir: string) =>
  JSON.parse(readFileSync(join(dir, 'meta', '_journal.json'), 'utf8')) as {
    entries: { tag: string }[];
  };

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
      const known = journalOf(findMigrationsDir()).entries.length;
      for (let i = 0; i <= known; i++)
        sqlite
          .prepare('insert into __drizzle_migrations (hash, created_at) values (?, ?)')
          .run(`h${i}`, i);
      sqlite.close();
      expect(() => makeHarness({ dataDir: dir })).toThrow(/newer version/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('0004 keeps existing error occurrences and their sessions', () => {
    const dir = mkdtempSync(join(tmpdir(), 'app-upgrade-'));
    try {
      // A migrations folder that stops before 0004, as an older build would have shipped it.
      const old = join(dir, 'drizzle');
      cpSync(findMigrationsDir(), old, { recursive: true });
      const journal = journalOf(old);
      const at = journal.entries.findIndex((e) => e.tag.startsWith('0004_'));
      expect(at).toBeGreaterThan(0);
      writeFileSync(
        join(old, 'meta', '_journal.json'),
        JSON.stringify({ ...journal, entries: journal.entries.slice(0, at) }),
      );
      const sqlite = new BetterSqlite3(join(dir, 'app.db'));
      sqlite.pragma('foreign_keys = ON');
      const db = drizzle(sqlite);
      runMigrations(db, sqlite, old);
      sqlite.exec(`
        insert into projects (id, name, public_key, secret_key_hash, created_at) values ('p','P','pk','h',1);
        insert into visitors (id, project_id, anon_id, first_seen, last_seen) values ('v','p','a',1,1);
        insert into sessions (id, project_id, visitor_id, started_at) values ('s','p','v',1);
        insert into issues (id, project_id, fingerprint, title, first_seen, last_seen) values ('i','p','f','t',1,1);
        insert into error_occurrences (id, issue_id, session_id, visitor_id, ts, message)
          values ('o','i','s','v',1,'boom');
      `);
      runMigrations(db, sqlite, findMigrationsDir());
      expect(sqlite.prepare('select * from error_occurrences').get()).toMatchObject({
        id: 'o',
        session_id: 's',
        visitor_id: 'v',
        trace_id: null,
        source: 'browser',
      });
      sqlite.close();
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
