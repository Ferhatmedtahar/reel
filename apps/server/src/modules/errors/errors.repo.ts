import type { Occurrence, Page } from '@app/shared';
import { and, count, desc, eq, gte, lt } from 'drizzle-orm';
import { newId } from '../../common/ids.ts';
import { defineProvider } from '../../core/index.ts';
import { Db } from '../../database/database.provider.ts';
import { decodeCursor, keysetBefore, toPage } from '../../database/keyset.ts';
import { errorOccurrences, issues } from '../../database/schema.ts';

export type IssueRow = typeof issues.$inferSelect;
type Status = IssueRow['status'];

export interface OccurrenceInput {
  eventId: string;
  projectId: string;
  fingerprint: string;
  title: string;
  sessionId: string | null;
  visitorId: string | null;
  ts: number;
  route: string | null;
  message: string;
  stack: string | null;
  requestId: string | null;
  traceId: string | null;
  source: 'browser' | 'server';
}

export interface RecordResult {
  issue: IssueRow;
  isNew: boolean;
  /** A resolved issue happened again, so it was reopened. */
  regression: boolean;
}

export const ErrorsRepo = defineProvider('ErrorsRepo', (inject) => {
  const { db } = inject(Db);
  return {
    /**
     * Files one occurrence under its issue in a single transaction. Returns null when this event was
     * already recorded (a retried batch), so counts never double.
     */
    record(i: OccurrenceInput): RecordResult | null {
      return db.transaction((tx) => {
        const existing = tx
          .select()
          .from(issues)
          .where(and(eq(issues.projectId, i.projectId), eq(issues.fingerprint, i.fingerprint)))
          .get();
        const issueId = existing?.id ?? newId();
        if (!existing) {
          tx.insert(issues)
            .values({
              id: issueId,
              projectId: i.projectId,
              fingerprint: i.fingerprint,
              title: i.title,
              status: 'open',
              firstSeen: i.ts,
              lastSeen: i.ts,
            })
            .run();
        }
        // A backend error has no visitor, so it never counts as another affected user.
        const visitorId = i.visitorId;
        const seenByVisitor = !visitorId
          ? true
          : existing
            ? tx
                .select({ n: count() })
                .from(errorOccurrences)
                .where(
                  and(
                    eq(errorOccurrences.issueId, issueId),
                    eq(errorOccurrences.visitorId, visitorId),
                  ),
                )
                .get()!.n > 0
            : false;
        const inserted = tx
          .insert(errorOccurrences)
          .values({
            id: i.eventId,
            issueId,
            sessionId: i.sessionId,
            visitorId: i.visitorId,
            ts: i.ts,
            route: i.route,
            message: i.message,
            stack: i.stack,
            requestId: i.requestId,
            traceId: i.traceId,
            source: i.source,
          })
          .onConflictDoNothing()
          .run().changes;
        if (!inserted) {
          if (!existing) tx.delete(issues).where(eq(issues.id, issueId)).run();
          return null;
        }
        const row = tx.select().from(issues).where(eq(issues.id, issueId)).get()!;
        const regression = row.status === 'resolved';
        const next = {
          count: row.count + 1,
          usersAffected: row.usersAffected + (seenByVisitor ? 0 : 1),
          lastSeen: Math.max(row.lastSeen, i.ts),
          firstSeen: Math.min(row.firstSeen, i.ts),
          status: (regression ? 'open' : row.status) as Status,
        };
        tx.update(issues).set(next).where(eq(issues.id, issueId)).run();
        return { issue: { ...row, ...next }, isNew: !existing, regression };
      });
    },

    countSince(issueId: string, since: number): number {
      return db
        .select({ n: count() })
        .from(errorOccurrences)
        .where(and(eq(errorOccurrences.issueId, issueId), gte(errorOccurrences.ts, since)))
        .get()!.n;
    },

    findById(id: string): IssueRow | undefined {
      return db.select().from(issues).where(eq(issues.id, id)).get();
    },

    setStatus(id: string, status: Status): void {
      db.update(issues).set({ status }).where(eq(issues.id, id)).run();
    },

    page(
      projectId: string,
      status: Status | undefined,
      from: number,
      to: number,
      cursor: string | undefined,
      limit: number,
    ): Page<IssueRow> {
      const rows = db
        .select()
        .from(issues)
        .where(
          and(
            eq(issues.projectId, projectId),
            status ? eq(issues.status, status) : undefined,
            gte(issues.lastSeen, from),
            lt(issues.lastSeen, to),
            keysetBefore(issues.lastSeen, issues.id, decodeCursor(cursor)),
          ),
        )
        .orderBy(desc(issues.lastSeen), desc(issues.id))
        .limit(limit + 1)
        .all();
      return toPage(rows, limit, (r) => [r.lastSeen, r.id]);
    },

    occurrences(issueId: string, cursor: string | undefined, limit: number): Page<Occurrence> {
      const rows = db
        .select()
        .from(errorOccurrences)
        .where(
          and(
            eq(errorOccurrences.issueId, issueId),
            keysetBefore(errorOccurrences.ts, errorOccurrences.id, decodeCursor(cursor)),
          ),
        )
        .orderBy(desc(errorOccurrences.ts), desc(errorOccurrences.id))
        .limit(limit + 1)
        .all();
      const page = toPage(rows, limit, (r) => [r.ts, r.id]);
      return {
        items: page.items.map((r) => ({
          id: r.id,
          sessionId: r.sessionId,
          ts: r.ts,
          route: r.route,
          message: r.message,
          stack: r.stack,
          requestId: r.requestId,
          source: r.source,
          traceId: r.traceId,
        })),
        nextCursor: page.nextCursor,
      };
    },
  };
});
