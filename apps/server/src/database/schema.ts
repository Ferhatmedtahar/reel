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
    /** Recording settings (see `recordingConfigSchema`). Null: the defaults. */
    recordingConfig: text('recording_config', { mode: 'json' }).$type<unknown>(),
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
    // Analytics read by type: counts, route stats, flow. Covering (route, visitor, session, id) so those
    // queries never touch the table. Measured in docs/plans/013-m9-hardening.md.
    index('events_project_type_ts_idx').on(
      t.projectId,
      t.type,
      t.ts,
      t.route,
      t.visitorId,
      t.sessionId,
      t.id,
    ),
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

export const requests = sqliteTable(
  'requests',
  {
    /** The id of the `request` event that produced the row, so a retried batch cannot duplicate it. */
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    sessionId: text('session_id').references(() => sessions.id, { onDelete: 'cascade' }),
    requestId: text('request_id'),
    traceId: text('trace_id'),
    source: text('source', { enum: ['browser', 'server'] }).notNull(),
    method: text('method').notNull(),
    route: text('route').notNull(),
    status: integer('status').notNull(),
    durationMs: integer('duration_ms').notNull().default(0),
    ts: integer('ts').notNull(),
  },
  (t) => [
    index('requests_project_ts_idx').on(t.projectId, t.ts),
    index('requests_session_ts_idx').on(t.sessionId, t.ts),
    index('requests_request_idx').on(t.projectId, t.requestId),
    index('requests_trace_idx').on(t.projectId, t.traceId),
  ],
);

/**
 * Server logs (`@app/node`) and browser console output (`log` events). Messages are scrubbed before they
 * are stored. A server log has no session; it is linked to one on read, through its trace id.
 */
export const logs = sqliteTable(
  'logs',
  {
    /** The id of the source event, so a retried batch cannot duplicate it. */
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    sessionId: text('session_id').references(() => sessions.id, { onDelete: 'cascade' }),
    traceId: text('trace_id'),
    source: text('source', { enum: ['browser', 'server'] }).notNull(),
    level: text('level', { enum: ['debug', 'info', 'warn', 'error'] }).notNull(),
    message: text('message').notNull(),
    attrs: text('attrs', { mode: 'json' }).$type<Record<string, unknown>>().notNull().default({}),
    route: text('route'),
    ts: integer('ts').notNull(),
  },
  (t) => [
    index('logs_project_ts_idx').on(t.projectId, t.ts),
    index('logs_trace_idx').on(t.projectId, t.traceId),
    index('logs_session_ts_idx').on(t.sessionId, t.ts),
  ],
);

export const issues = sqliteTable(
  'issues',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    fingerprint: text('fingerprint').notNull(),
    title: text('title').notNull(),
    status: text('status', { enum: ['open', 'resolved', 'ignored'] })
      .notNull()
      .default('open'),
    firstSeen: integer('first_seen').notNull(),
    lastSeen: integer('last_seen').notNull(),
    count: integer('count').notNull().default(0),
    usersAffected: integer('users_affected').notNull().default(0),
  },
  (t) => [
    uniqueIndex('issues_fingerprint_idx').on(t.projectId, t.fingerprint),
    index('issues_page_idx').on(t.projectId, t.lastSeen, t.id),
    index('issues_status_page_idx').on(t.projectId, t.status, t.lastSeen, t.id),
  ],
);

export const errorOccurrences = sqliteTable(
  'error_occurrences',
  {
    /** The id of the `error` event, for the same idempotency reason as `requests.id`. */
    id: text('id').primaryKey(),
    issueId: text('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    /** Null for a backend error: it is linked to a session on read, through its trace id. */
    sessionId: text('session_id').references(() => sessions.id, { onDelete: 'cascade' }),
    visitorId: text('visitor_id').references(() => visitors.id, { onDelete: 'cascade' }),
    ts: integer('ts').notNull(),
    route: text('route'),
    message: text('message').notNull(),
    stack: text('stack'),
    requestId: text('request_id'),
    traceId: text('trace_id'),
    source: text('source', { enum: ['browser', 'server'] })
      .notNull()
      .default('browser'),
  },
  (t) => [
    index('error_occurrences_page_idx').on(t.issueId, t.ts, t.id),
    index('error_occurrences_visitor_idx').on(t.issueId, t.visitorId),
    index('error_occurrences_session_idx').on(t.sessionId, t.ts),
    index('error_occurrences_trace_idx').on(t.traceId),
  ],
);

export const alertRules = sqliteTable(
  'alert_rules',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    type: text('type', {
      enum: ['new_issue', 'regression', 'spike', 'failing_requests'],
    }).notNull(),
    config: text('config', { mode: 'json' })
      .$type<Record<string, number>>()
      .notNull()
      .default(sql`'{}'`),
    channel: text('channel', { enum: ['webhook', 'telegram'] }).notNull(),
    enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [uniqueIndex('alert_rules_unique_idx').on(t.projectId, t.type, t.channel)],
);

export const alertDeliveries = sqliteTable(
  'alert_deliveries',
  {
    id: text('id').primaryKey(),
    ruleId: text('rule_id')
      .notNull()
      .references(() => alertRules.id, { onDelete: 'cascade' }),
    /** Null for alerts that are about a whole project, such as a failing request rate. */
    issueId: text('issue_id').references(() => issues.id, { onDelete: 'cascade' }),
    sentAt: integer('sent_at').notNull(),
    status: text('status', { enum: ['pending', 'sent', 'failed', 'rate_limited'] }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    detail: text('detail'),
  },
  (t) => [
    index('alert_deliveries_cooldown_idx').on(t.ruleId, t.issueId, t.sentAt),
    index('alert_deliveries_page_idx').on(t.sentAt, t.id),
  ],
);

/** One stored piece of a recording. The bytes live in ReplayStorage; this row says where and what. */
export const replayChunks = sqliteTable(
  'replay_chunks',
  {
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    /** Server-clock times: the client's rrweb timestamps shifted by that batch's clock skew. */
    firstTs: integer('first_ts').notNull(),
    lastTs: integer('last_ts').notNull(),
    eventCount: integer('event_count').notNull(),
    hasSnapshot: integer('has_snapshot', { mode: 'boolean' }).notNull(),
    /** Compressed size on disk. */
    bytes: integer('bytes').notNull(),
    storageKey: text('storage_key').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.sessionId, t.seq] }),
    index('replay_chunks_retention_idx').on(t.projectId, t.firstTs),
  ],
);

/**
 * Summed heatmap cells, one row per (project, route, viewport class, UTC day, kind, cell). Filled at ingest
 * from page summaries. Day granularity keeps the table small; ranges are rounded to whole days.
 */
export const heatmapCells = sqliteTable(
  'heatmap_cells',
  {
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    route: text('route').notNull(),
    viewport: text('viewport', { enum: ['mobile', 'tablet', 'desktop'] }).notNull(),
    /** UTC day as epoch ms of its midnight. */
    day: integer('day').notNull(),
    kind: text('kind', { enum: ['click', 'move'] }).notNull(),
    x: integer('x').notNull(),
    y: integer('y').notNull(),
    count: integer('count').notNull(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.route, t.viewport, t.kind, t.day, t.x, t.y] })],
);

/** OAuth 2.1 clients that registered themselves (RFC 7591) to use the MCP endpoint. Public clients only. */
export const oauthClients = sqliteTable('oauth_clients', {
  /** The `client_id`. Random, not secret. */
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  redirectUris: text('redirect_uris', { mode: 'json' }).$type<string[]>().notNull(),
  createdAt: integer('created_at').notNull(),
  lastUsedAt: integer('last_used_at'),
});

/** Authorization codes: hashed, single use, 10 minutes. */
export const oauthCodes = sqliteTable(
  'oauth_codes',
  {
    codeHash: text('code_hash').primaryKey(),
    clientId: text('client_id')
      .notNull()
      .references(() => oauthClients.id, { onDelete: 'cascade' }),
    adminId: text('admin_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    redirectUri: text('redirect_uri').notNull(),
    codeChallenge: text('code_challenge').notNull(),
    projectIds: text('project_ids', { mode: 'json' }).$type<string[]>().notNull(),
    scope: text('scope').notNull(),
    expiresAt: integer('expires_at').notNull(),
    usedAt: integer('used_at'),
  },
  (t) => [index('oauth_codes_expires_idx').on(t.expiresAt)],
);

/**
 * Every credential that can call `/mcp`: OAuth access and refresh tokens and personal access tokens.
 * Stored as HMAC hashes only. Refresh tokens of one login share a family, so reuse can revoke all of them.
 */
export const apiTokens = sqliteTable(
  'api_tokens',
  {
    id: text('id').primaryKey(),
    tokenHash: text('token_hash').notNull().unique(),
    kind: text('kind', { enum: ['access', 'refresh', 'pat'] }).notNull(),
    /** Personal tokens have a name; OAuth tokens show their client's name. */
    name: text('name'),
    familyId: text('family_id'),
    clientId: text('client_id').references(() => oauthClients.id, { onDelete: 'cascade' }),
    adminId: text('admin_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    projectIds: text('project_ids', { mode: 'json' }).$type<string[]>().notNull(),
    scope: text('scope').notNull(),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
    revokedAt: integer('revoked_at'),
    /** Set when a refresh token was exchanged; using it again means it leaked. */
    usedAt: integer('used_at'),
    lastUsedAt: integer('last_used_at'),
  },
  (t) => [
    index('api_tokens_family_idx').on(t.familyId),
    index('api_tokens_admin_idx').on(t.adminId, t.kind),
    index('api_tokens_client_idx').on(t.clientId),
  ],
);

/** One row per MCP tool call: who, which tool, which project, how it went. Never the token itself. */
export const mcpAudit = sqliteTable(
  'mcp_audit',
  {
    id: text('id').primaryKey(),
    ts: integer('ts').notNull(),
    tokenId: text('token_id'),
    adminId: text('admin_id'),
    /** The OAuth client name or the personal token name, kept even after the token is deleted. */
    actor: text('actor').notNull(),
    tool: text('tool').notNull(),
    projectId: text('project_id'),
    args: text('args').notNull(),
    result: text('result', { enum: ['ok', 'error', 'denied'] }).notNull(),
    durationMs: integer('duration_ms').notNull(),
  },
  (t) => [
    index('mcp_audit_ts_idx').on(t.ts, t.id),
    index('mcp_audit_token_idx').on(t.tokenId, t.ts),
  ],
);

/**
 * Privacy actions: erasing a person, retention runs, AI tokens revoked by a password change. Holds counts and a
 * hash of the erased id, never the id or any data. Kept for the life of the install (it is small).
 */
export const privacyAudit = sqliteTable(
  'privacy_audit',
  {
    id: text('id').primaryKey(),
    ts: integer('ts').notNull(),
    kind: text('kind', { enum: ['erase', 'retention', 'ai_tokens_revoked'] }).notNull(),
    actor: text('actor').notNull(),
    projectId: text('project_id'),
    subject: text('subject'),
    counts: text('counts', { mode: 'json' }).$type<Record<string, number>>().notNull(),
  },
  (t) => [index('privacy_audit_ts_idx').on(t.ts, t.id)],
);

/** Instance-wide settings saved from the dashboard. Secrets are stored encrypted (see settings.crypto.ts). */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

/** Dashboard assistant chats, one project each. Untouched chats expire with the events retention window. */
export const assistantChats = sqliteTable(
  'assistant_chats',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    adminId: text('admin_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    /** Set when the admin pins the chat; pinned chats list first, newest pin first. */
    pinnedAt: integer('pinned_at'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [
    index('assistant_chats_project_idx').on(t.projectId, t.updatedAt, t.id),
    index('assistant_chats_updated_idx').on(t.updatedAt),
  ],
);

/** One turn of a chat. Attachment bytes are never stored: `meta` holds their names only. */
export const assistantMessages = sqliteTable(
  'assistant_messages',
  {
    id: text('id').primaryKey(),
    chatId: text('chat_id')
      .notNull()
      .references(() => assistantChats.id, { onDelete: 'cascade' }),
    role: text('role', { enum: ['user', 'assistant'] }).notNull(),
    text: text('text').notNull(),
    meta: text('meta', { mode: 'json' })
      .$type<{
        model?: string | null;
        attachments?: { name: string; type: string }[];
        tools?: { name: string; ok: boolean; args?: string; ms?: number; preview?: string }[];
        thoughts?: string;
        error?: string | null;
      }>()
      .notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('assistant_messages_chat_idx').on(t.chatId, t.createdAt, t.id)],
);
