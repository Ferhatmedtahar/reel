import { and, count, eq, inArray, isNotNull, isNull, lt, sql, type SQL } from 'drizzle-orm';
import { defineProvider } from '../../core/index.ts';
import { Db } from '../../database/database.provider.ts';
import {
  apiTokens,
  errorOccurrences,
  events,
  logs,
  oauthCodes,
  pins,
  privacyAudit,
  projects,
  replayChunks,
  requests,
  sessions,
  visitors,
} from '../../database/schema.ts';

/** SQLite limits bound parameters; big `in (...)` lists are sent in slices of this size. */
export const SLICE = 500;

export function slices<T>(items: T[], size = SLICE): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export interface ReplayRowRef {
  sessionId: string;
  seq: number;
  storageKey: string;
  bytes: number;
}

/** Tables that are swept by age. Each has a `ts` column and an `id` primary key. */
export type SweptTable = 'events' | 'requests' | 'logs' | 'error_occurrences';
const SWEPT_SQL: Record<SweptTable, string> = {
  events: 'events',
  requests: 'requests',
  logs: 'logs',
  error_occurrences: 'error_occurrences',
};

/** A retention pass covers one project (its own limits) or every project except those with their own limits. */
export type RetentionScope = { project: string } | { except: string[] };

function inScope(column: string, scope?: RetentionScope): SQL {
  if (!scope) return sql`1 = 1`;
  if ('project' in scope) return sql`${sql.raw(column)} = ${scope.project}`;
  if (scope.except.length === 0) return sql`1 = 1`;
  return sql`${sql.raw(column)} not in (${sql.join(
    scope.except.map((id) => sql`${id}`),
    sql`, `,
  )})`;
}

export const PrivacyRepo = defineProvider('PrivacyRepo', (inject) => {
  const handle = inject(Db);
  const { db } = handle;

  return {
    projectExists(projectId: string): boolean {
      return Boolean(
        db.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).get(),
      );
    },

    /** Visitor rows of one person in one project: every row with the user id, or the one anonymous row. */
    visitorIdsOf(projectId: string, who: { userId: string } | { anonId: string }): string[] {
      const where =
        'userId' in who
          ? and(eq(visitors.projectId, projectId), eq(visitors.userId, who.userId))
          : and(eq(visitors.projectId, projectId), eq(visitors.anonId, who.anonId));
      return db
        .select({ id: visitors.id })
        .from(visitors)
        .where(where)
        .all()
        .map((r) => r.id);
    },

    sessionIdsOfVisitors(visitorIds: string[]): string[] {
      const out: string[] = [];
      for (const part of slices(visitorIds)) {
        out.push(
          ...db
            .select({ id: sessions.id })
            .from(sessions)
            .where(inArray(sessions.visitorId, part))
            .all()
            .map((r) => r.id),
        );
      }
      return out;
    },

    /** Counts what erasing these rows would remove. Nothing is changed. */
    countPerson(visitorIds: string[], sessionIds: string[]) {
      const countIn = (table: typeof events | typeof requests | typeof logs, ids: string[]) => {
        let n = 0;
        for (const part of slices(ids)) {
          n +=
            db.select({ n: count() }).from(table).where(inArray(table.sessionId, part)).get()?.n ??
            0;
        }
        return n;
      };
      let errorsN = 0;
      for (const part of slices(visitorIds)) {
        errorsN +=
          db
            .select({ n: count() })
            .from(errorOccurrences)
            .where(inArray(errorOccurrences.visitorId, part))
            .get()?.n ?? 0;
      }
      let replayN = 0;
      for (const part of slices(sessionIds)) {
        replayN +=
          db
            .select({ n: count() })
            .from(replayChunks)
            .where(inArray(replayChunks.sessionId, part))
            .get()?.n ?? 0;
      }
      return {
        visitors: visitorIds.length,
        sessions: sessionIds.length,
        events: countIn(events, sessionIds),
        requests: countIn(requests, sessionIds),
        logs: countIn(logs, sessionIds),
        errorOccurrences: errorsN,
        replayChunks: replayN,
      };
    },

    /**
     * Trace ids of the browser requests these sessions made. Backend rows (no session of their own) are linked to
     * a person only through these, the same way the session timeline links them.
     */
    traceIdsOfSessions(sessionIds: string[]): string[] {
      const out = new Set<string>();
      for (const part of slices(sessionIds)) {
        for (const r of db
          .selectDistinct({ id: requests.traceId })
          .from(requests)
          .where(
            and(
              inArray(requests.sessionId, part),
              eq(requests.source, 'browser'),
              isNotNull(requests.traceId),
            ),
          )
          .all()) {
          if (r.id) out.add(r.id);
        }
      }
      return [...out];
    },

    /** Backend (source = server) rows of one project that carry one of these trace ids. */
    countBackend(projectId: string, traceIds: string[]) {
      const tally = { requests: 0, logs: 0, errorOccurrences: 0 };
      for (const part of slices(traceIds)) {
        tally.requests +=
          db
            .select({ n: count() })
            .from(requests)
            .where(
              and(
                eq(requests.projectId, projectId),
                eq(requests.source, 'server'),
                inArray(requests.traceId, part),
              ),
            )
            .get()?.n ?? 0;
        tally.logs +=
          db
            .select({ n: count() })
            .from(logs)
            .where(
              and(
                eq(logs.projectId, projectId),
                eq(logs.source, 'server'),
                inArray(logs.traceId, part),
              ),
            )
            .get()?.n ?? 0;
        tally.errorOccurrences +=
          db
            .select({ n: count() })
            .from(errorOccurrences)
            .where(
              and(
                eq(errorOccurrences.source, 'server'),
                inArray(errorOccurrences.traceId, part),
                sql`${errorOccurrences.issueId} in (select id from issues where project_id = ${projectId})`,
              ),
            )
            .get()?.n ?? 0;
      }
      return tally;
    },

    /** Storage keys of every recording chunk of these sessions. The files go after the rows are gone. */
    replayRefsOfSessions(sessionIds: string[]): ReplayRowRef[] {
      const out: ReplayRowRef[] = [];
      for (const part of slices(sessionIds)) {
        out.push(
          ...db
            .select({
              sessionId: replayChunks.sessionId,
              seq: replayChunks.seq,
              storageKey: replayChunks.storageKey,
              bytes: replayChunks.bytes,
            })
            .from(replayChunks)
            .where(inArray(replayChunks.sessionId, part))
            .all(),
        );
      }
      return out;
    },

    /**
     * Removes the person in one transaction: their backend rows (by trace id), the admin pins that point at them,
     * then the visitors. Deleting the visitors cascades to their sessions and everything under them (foreign
     * keys are on). Returns how many pins went.
     */
    deletePerson(p: {
      projectId: string;
      visitorIds: string[];
      sessionIds: string[];
      traceIds: string[];
      /** The raw user id or anonymous id: a pin may reference the person by it instead of by row id. */
      rawId: string;
    }): number {
      return db.transaction((tx) => {
        for (const part of slices(p.traceIds)) {
          tx.delete(requests)
            .where(
              and(
                eq(requests.projectId, p.projectId),
                eq(requests.source, 'server'),
                inArray(requests.traceId, part),
              ),
            )
            .run();
          tx.delete(logs)
            .where(
              and(
                eq(logs.projectId, p.projectId),
                eq(logs.source, 'server'),
                inArray(logs.traceId, part),
              ),
            )
            .run();
          tx.delete(errorOccurrences)
            .where(
              and(
                eq(errorOccurrences.source, 'server'),
                inArray(errorOccurrences.traceId, part),
                sql`${errorOccurrences.issueId} in (select id from issues where project_id = ${p.projectId})`,
              ),
            )
            .run();
        }
        let pinsRemoved = 0;
        for (const part of slices(p.sessionIds)) {
          pinsRemoved += tx
            .delete(pins)
            .where(and(eq(pins.kind, 'session'), inArray(pins.refId, part)))
            .run().changes;
        }
        for (const part of slices([...p.visitorIds, p.rawId])) {
          pinsRemoved += tx
            .delete(pins)
            .where(and(eq(pins.kind, 'user'), inArray(pins.refId, part)))
            .run().changes;
        }
        for (const part of slices(p.visitorIds)) {
          tx.delete(visitors).where(inArray(visitors.id, part)).run();
        }
        return pinsRemoved;
      });
    },

    // Retention. Each method removes at most `limit` rows and returns what it removed, so the job can loop
    // in small transactions instead of one long lock.

    /** Recording chunks created before the cutoff: rows and the session byte totals move together. */
    replayOlderThan(cutoff: number, limit: number, scope?: RetentionScope): ReplayRowRef[] {
      return db
        .select({
          sessionId: replayChunks.sessionId,
          seq: replayChunks.seq,
          storageKey: replayChunks.storageKey,
          bytes: replayChunks.bytes,
        })
        .from(replayChunks)
        .where(and(lt(replayChunks.createdAt, cutoff), inScope('project_id', scope)))
        .limit(limit)
        .all();
    },

    deleteReplayRows(refs: ReplayRowRef[]): void {
      db.transaction((tx) => {
        const bySession = new Map<string, number>();
        for (const r of refs) {
          tx.delete(replayChunks)
            .where(and(eq(replayChunks.sessionId, r.sessionId), eq(replayChunks.seq, r.seq)))
            .run();
          bySession.set(r.sessionId, (bySession.get(r.sessionId) ?? 0) + r.bytes);
        }
        for (const [sessionId, bytes] of bySession) {
          tx.update(sessions)
            .set({ replayBytes: sql`max(0, ${sessions.replayBytes} - ${bytes})` })
            .where(eq(sessions.id, sessionId))
            .run();
        }
      });
    },

    /** Sessions that started before the cutoff, at most `limit`. */
    sessionsStartedBefore(cutoff: number, limit: number, scope?: RetentionScope): string[] {
      return db
        .select({ id: sessions.id })
        .from(sessions)
        .where(and(lt(sessions.startedAt, cutoff), inScope('project_id', scope)))
        .limit(limit)
        .all()
        .map((r) => r.id);
    },

    deleteSessions(sessionIds: string[]): void {
      db.transaction((tx) => {
        for (const part of slices(sessionIds)) {
          tx.delete(sessions).where(inArray(sessions.id, part)).run();
        }
      });
    },

    /** Deletes up to `limit` rows older than the cutoff from one swept table. */
    sweepOlderThan(
      table: SweptTable,
      cutoff: number,
      limit: number,
      scope?: RetentionScope,
    ): number {
      const name = sql.raw(SWEPT_SQL[table]);
      // Occurrences carry no project column of their own: their issue does.
      const tableScope =
        table === 'error_occurrences'
          ? sql`issue_id IN (SELECT id FROM issues WHERE ${inScope('project_id', scope)})`
          : inScope('project_id', scope);
      return db.run(
        sql`DELETE FROM ${name} WHERE id IN (SELECT id FROM ${name} WHERE ts < ${Number(cutoff)} AND ${tableScope} LIMIT ${Number(limit)})`,
      ).changes;
    },

    /** Visitors not seen since the cutoff and with no session left. */
    deleteOrphanVisitors(cutoff: number, limit: number, scope?: RetentionScope): number {
      return db.run(
        sql`DELETE FROM visitors WHERE id IN (
              SELECT v.id FROM visitors v
              WHERE v.last_seen < ${cutoff} AND ${inScope('v.project_id', scope)}
                AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.visitor_id = v.id)
              LIMIT ${limit})`,
      ).changes;
    },

    /** Issues not seen since the cutoff whose occurrences are all gone. */
    deleteOrphanIssues(cutoff: number, limit: number, scope?: RetentionScope): number {
      return db.run(
        sql`DELETE FROM issues WHERE id IN (
              SELECT i.id FROM issues i
              WHERE i.last_seen < ${cutoff} AND ${inScope('i.project_id', scope)}
                AND NOT EXISTS (SELECT 1 FROM error_occurrences o WHERE o.issue_id = i.id)
              LIMIT ${limit})`,
      ).changes;
    },

    /**
     * Every AI credential still live (OAuth access and refresh, personal tokens), and every unused authorization
     * code, which could otherwise still be traded for a fresh token after the change. Returns the tokens revoked.
     */
    revokeAllAiTokens(now: number): number {
      return db.transaction((tx) => {
        tx.delete(oauthCodes).run();
        return tx.update(apiTokens).set({ revokedAt: now }).where(isNull(apiTokens.revokedAt)).run()
          .changes;
      });
    },

    /** After a retention pass the tables changed a lot: refresh the planner's statistics. */
    optimize(): void {
      handle.optimize();
    },

    insertAudit(row: typeof privacyAudit.$inferInsert): void {
      db.insert(privacyAudit).values(row).run();
    },

    listAudit(limit: number) {
      return db
        .select()
        .from(privacyAudit)
        .orderBy(sql`${privacyAudit.ts} desc`)
        .limit(limit)
        .all();
    },
  };
});
