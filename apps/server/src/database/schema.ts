import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

/**
 * Conventions: ids are text (uuid v7), times are integer epoch milliseconds in UTC, json columns are text.
 * Only `*.repo.ts` files and `database/` may import this file (enforced by architecture.test.ts).
 */

export const projects = sqliteTable(
  'projects',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    publicKey: text('public_key').notNull().unique(),
    secretKeyHash: text('secret_key_hash').notNull(),
    allowedOrigins: text('allowed_origins', { mode: 'json' })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    retentionDaysEvents: integer('retention_days_events').notNull().default(90),
    retentionDaysReplay: integer('retention_days_replay').notNull().default(30),
    sampleRate: real('sample_rate').notNull().default(1),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('projects_created_idx').on(t.createdAt, t.id)],
);

export const adminUsers = sqliteTable('admin_users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: integer('created_at').notNull(),
});

export const adminSessions = sqliteTable(
  'admin_sessions',
  {
    id: text('id').primaryKey(),
    adminId: text('admin_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: integer('expires_at').notNull(),
  },
  (t) => [index('admin_sessions_expires_idx').on(t.expiresAt)],
);

export const preferences = sqliteTable(
  'preferences',
  {
    adminId: text('admin_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    value: text('value', { mode: 'json' }).$type<unknown>().notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.adminId, t.key] })],
);

export const pins = sqliteTable(
  'pins',
  {
    id: text('id').primaryKey(),
    adminId: text('admin_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['session', 'user', 'route', 'issue'] }).notNull(),
    refId: text('ref_id').notNull(),
    note: text('note').notNull().default(''),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    uniqueIndex('pins_unique_idx').on(t.adminId, t.kind, t.refId),
    index('pins_page_idx').on(t.adminId, t.createdAt, t.id),
  ],
);

export const visitors = sqliteTable(
  'visitors',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    anonId: text('anon_id').notNull(),
    userId: text('user_id'),
    traits: text('traits', { mode: 'json' })
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'`),
    firstSeen: integer('first_seen').notNull(),
    lastSeen: integer('last_seen').notNull(),
  },
  (t) => [
    uniqueIndex('visitors_anon_idx').on(t.projectId, t.anonId),
    index('visitors_user_idx').on(t.projectId, t.userId),
  ],
);

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    visitorId: text('visitor_id')
      .notNull()
      .references(() => visitors.id, { onDelete: 'cascade' }),
    startedAt: integer('started_at').notNull(),
    endedAt: integer('ended_at'),
    durationMs: integer('duration_ms').notNull().default(0),
    entryRoute: text('entry_route'),
    exitRoute: text('exit_route'),
    pageviews: integer('pageviews').notNull().default(0),
    clicks: integer('clicks').notNull().default(0),
    errors: integer('errors').notNull().default(0),
    rageClicks: integer('rage_clicks').notNull().default(0),
    deadClicks: integer('dead_clicks').notNull().default(0),
    device: text('device'),
    browser: text('browser'),
    os: text('os'),
    viewportW: integer('viewport_w'),
    viewportH: integer('viewport_h'),
    replayFirstTs: integer('replay_first_ts'),
    replayBytes: integer('replay_bytes').notNull().default(0),
    flags: text('flags', { mode: 'json' })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
  },
  (t) => [
    index('sessions_page_idx').on(t.projectId, t.startedAt, t.id),
    index('sessions_visitor_idx').on(t.visitorId, t.startedAt),
  ],
);

export const events = sqliteTable(
  'events',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    visitorId: text('visitor_id')
      .notNull()
      .references(() => visitors.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    ts: integer('ts').notNull(),
    url: text('url').notNull(),
    route: text('route'),
    props: text('props', { mode: 'json' })
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'`),
  },
  (t) => [
    index('events_project_ts_idx').on(t.projectId, t.ts),
    index('events_session_ts_idx').on(t.sessionId, t.ts),
    index('events_route_ts_idx').on(t.projectId, t.route, t.ts),
  ],
);

export const tags = sqliteTable(
  'tags',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    uniqueIndex('tags_name_idx').on(t.projectId, t.name),
    index('tags_page_idx').on(t.projectId, t.createdAt, t.id),
  ],
);

export const sessionTags = sqliteTable(
  'session_tags',
  {
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.tagId] })],
);

export const replayMarks = sqliteTable(
  'replay_marks',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    offsetMs: integer('offset_ms').notNull(),
    note: text('note').notNull(),
    adminId: text('admin_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('replay_marks_session_idx').on(t.sessionId, t.offsetMs)],
);
