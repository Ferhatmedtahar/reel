import type { LogLevel, Page } from '@app/shared';
import { and, desc, eq, gte, inArray, lt, or, sql } from 'drizzle-orm';
import { defineProvider } from '../../core/index.ts';
import { Db } from '../../database/database.provider.ts';
import { decodeCursor, keysetBefore, toPage } from '../../database/keyset.ts';
import {
  errorOccurrences,
  issues,
  logs,
  requests,
  sessions,
  visitors,
} from '../../database/schema.ts';

export type RequestRow = typeof requests.$inferSelect;
export type LogRow = typeof logs.$inferSelect;

const LEVEL_ORDER: LogLevel[] = ['debug', 'info', 'warn', 'error'];

/** `%` and `_` in user text are literal, not wildcards. */
const contains = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export interface LogFilter {
  from: number;
  to: number;
  minLevel?: LogLevel;
  text?: string;
  source?: 'browser' | 'server';
  sessionId?: string;
  traceId?: string;
}

/** Reads the MCP tools need that no dashboard screen has: logs, failed requests and whole traces. */
export const McpRepo = defineProvider('McpRepo', (inject) => {
  const { db } = inject(Db);
  return {
    projectOfVisitor(id: string): string | undefined {
      return db.select({ p: visitors.projectId }).from(visitors).where(eq(visitors.id, id)).get()
        ?.p;
    },

    projectOfSession(id: string): string | undefined {
      return db.select({ p: sessions.projectId }).from(sessions).where(eq(sessions.id, id)).get()
        ?.p;
    },

    /** People by your own user id (exact or partial) or by anonymous id. */
    findUsers(projectId: string, query: string, limit: number) {
      return db
        .select({
          id: visitors.id,
          userId: visitors.userId,
          anonId: visitors.anonId,
          firstSeen: visitors.firstSeen,
          lastSeen: visitors.lastSeen,
        })
        .from(visitors)
        .where(
          and(
            eq(visitors.projectId, projectId),
            or(
              eq(visitors.anonId, query),
              sql`${visitors.userId} like ${contains(query)} escape '\\'`,
            ),
          ),
        )
        .orderBy(desc(visitors.lastSeen))
        .limit(limit)
        .all();
    },

    failedRequests(
      projectId: string,
      f: { from: number; to: number; source?: 'browser' | 'server'; route?: string },
      cursor: string | undefined,
      limit: number,
    ): Page<RequestRow> {
      const rows = db
        .select()
        .from(requests)
        .where(
          and(
            eq(requests.projectId, projectId),
            gte(requests.ts, f.from),
            lt(requests.ts, f.to),
            or(gte(requests.status, 400), eq(requests.status, 0)),
            f.source ? eq(requests.source, f.source) : undefined,
            f.route ? sql`${requests.route} like ${contains(f.route)} escape '\\'` : undefined,
            keysetBefore(requests.ts, requests.id, decodeCursor(cursor)),
          ),
        )
        .orderBy(desc(requests.ts), desc(requests.id))
        .limit(limit + 1)
        .all();
      return toPage(rows, limit, (r) => [r.ts, r.id]);
    },

    logs(projectId: string, f: LogFilter, cursor: string | undefined, limit: number): Page<LogRow> {
      const levels = f.minLevel ? LEVEL_ORDER.slice(LEVEL_ORDER.indexOf(f.minLevel)) : undefined;
      const rows = db
        .select()
        .from(logs)
        .where(
          and(
            eq(logs.projectId, projectId),
            gte(logs.ts, f.from),
            lt(logs.ts, f.to),
            levels ? inArray(logs.level, levels) : undefined,
            f.text ? sql`${logs.message} like ${contains(f.text)} escape '\\'` : undefined,
            f.source ? eq(logs.source, f.source) : undefined,
            f.sessionId ? eq(logs.sessionId, f.sessionId) : undefined,
            f.traceId ? eq(logs.traceId, f.traceId) : undefined,
            keysetBefore(logs.ts, logs.id, decodeCursor(cursor)),
          ),
        )
        .orderBy(desc(logs.ts), desc(logs.id))
        .limit(limit + 1)
        .all();
      return toPage(rows, limit, (r) => [r.ts, r.id]);
    },

    /** Everything that shares one trace id, browser and server, oldest first. Bounded. */
    trace(projectId: string, traceId: string) {
      const reqs = db
        .select()
        .from(requests)
        .where(and(eq(requests.projectId, projectId), eq(requests.traceId, traceId)))
        .orderBy(requests.ts)
        .limit(200)
        .all();
      const errors = db
        .select({
          id: errorOccurrences.id,
          issueId: errorOccurrences.issueId,
          title: issues.title,
          source: errorOccurrences.source,
          sessionId: errorOccurrences.sessionId,
          ts: errorOccurrences.ts,
          route: errorOccurrences.route,
          message: errorOccurrences.message,
          stack: errorOccurrences.stack,
        })
        .from(errorOccurrences)
        .innerJoin(issues, eq(issues.id, errorOccurrences.issueId))
        .where(and(eq(errorOccurrences.traceId, traceId), eq(issues.projectId, projectId)))
        .orderBy(errorOccurrences.ts)
        .limit(200)
        .all();
      const logRows = db
        .select()
        .from(logs)
        .where(and(eq(logs.projectId, projectId), eq(logs.traceId, traceId)))
        .orderBy(logs.ts)
        .limit(200)
        .all();
      return { requests: reqs, errors, logs: logRows };
    },
  };
});
