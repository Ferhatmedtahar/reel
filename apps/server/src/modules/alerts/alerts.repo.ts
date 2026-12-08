import type { AlertDelivery, AlertRule, AlertSent, Page } from '@app/shared';
import { and, count, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import { newId } from '../../common/ids.ts';
import { defineProvider } from '../../core/index.ts';
import { Db } from '../../database/database.provider.ts';
import { decodeCursor, keysetBefore, toPage } from '../../database/keyset.ts';
import { alertDeliveries, alertRules, requests } from '../../database/schema.ts';

export type RuleRow = typeof alertRules.$inferSelect;
type Status = (typeof alertDeliveries.$inferSelect)['status'];

export const toRule = (r: RuleRow): AlertRule => ({
  id: r.id,
  projectId: r.projectId,
  type: r.type,
  channel: r.channel,
  enabled: r.enabled,
  config: r.config,
});

export const AlertsRepo = defineProvider('AlertsRepo', (inject) => {
  const { db } = inject(Db);
  return {
    rules(projectId: string): RuleRow[] {
      return db
        .select()
        .from(alertRules)
        .where(eq(alertRules.projectId, projectId))
        .orderBy(alertRules.type, alertRules.channel)
        .all();
    },
    insertRules(rows: (typeof alertRules.$inferInsert)[]): void {
      for (const r of rows) db.insert(alertRules).values(r).onConflictDoNothing().run();
    },
    ruleById(id: string): RuleRow | undefined {
      return db.select().from(alertRules).where(eq(alertRules.id, id)).get();
    },
    updateRule(id: string, patch: { enabled?: boolean; config?: Record<string, number> }): void {
      db.update(alertRules).set(patch).where(eq(alertRules.id, id)).run();
    },

    /** Newest delivery for this rule and subject, used for the cooldown. */
    lastDeliveryAt(ruleId: string, issueId: string | null): number | undefined {
      return db
        .select({ at: alertDeliveries.sentAt })
        .from(alertDeliveries)
        .where(
          and(
            eq(alertDeliveries.ruleId, ruleId),
            issueId ? eq(alertDeliveries.issueId, issueId) : isNull(alertDeliveries.issueId),
            inArray(alertDeliveries.status, ['pending', 'sent', 'failed']),
          ),
        )
        .orderBy(desc(alertDeliveries.sentAt))
        .limit(1)
        .get()?.at;
    },
    insertDelivery(row: {
      ruleId: string;
      issueId: string | null;
      sentAt: number;
      status: Status;
    }): string {
      const id = newId();
      db.insert(alertDeliveries)
        .values({ id, attempts: 0, ...row })
        .run();
      return id;
    },
    finishDelivery(id: string, status: Status, attempts: number, detail: string | null): void {
      db.update(alertDeliveries)
        .set({ status, attempts, detail })
        .where(eq(alertDeliveries.id, id))
        .run();
    },

    deliveriesForIssue(issueId: string): AlertSent[] {
      return db
        .select({
          type: alertRules.type,
          channel: alertRules.channel,
          status: alertDeliveries.status,
          sentAt: alertDeliveries.sentAt,
        })
        .from(alertDeliveries)
        .innerJoin(alertRules, eq(alertRules.id, alertDeliveries.ruleId))
        .where(eq(alertDeliveries.issueId, issueId))
        .orderBy(desc(alertDeliveries.sentAt))
        .limit(20)
        .all();
    },

    deliveriesPage(
      projectId: string,
      cursor: string | undefined,
      limit: number,
    ): Page<AlertDelivery> {
      const rows = db
        .select({
          id: alertDeliveries.id,
          ruleId: alertDeliveries.ruleId,
          type: alertRules.type,
          channel: alertRules.channel,
          issueId: alertDeliveries.issueId,
          status: alertDeliveries.status,
          attempts: alertDeliveries.attempts,
          sentAt: alertDeliveries.sentAt,
        })
        .from(alertDeliveries)
        .innerJoin(alertRules, eq(alertRules.id, alertDeliveries.ruleId))
        .where(
          and(
            eq(alertRules.projectId, projectId),
            keysetBefore(alertDeliveries.sentAt, alertDeliveries.id, decodeCursor(cursor)),
          ),
        )
        .orderBy(desc(alertDeliveries.sentAt), desc(alertDeliveries.id))
        .limit(limit + 1)
        .all();
      return toPage(rows, limit, (r) => [r.sentAt, r.id]);
    },

    /** Browser requests since `since`: how many, and how many failed (status 0 or 400 and up). */
    requestStats(projectId: string, since: number): { total: number; failed: number } {
      const row = db
        .select({
          total: count(),
          failed: sql<number>`coalesce(sum(case when ${requests.status} = 0 or ${requests.status} >= 400 then 1 else 0 end), 0)`,
        })
        .from(requests)
        .where(
          and(
            eq(requests.projectId, projectId),
            gte(requests.ts, since),
            lt(requests.ts, Date.now() + 60_000),
          ),
        )
        .get();
      return { total: row?.total ?? 0, failed: row?.failed ?? 0 };
    },
  };
});
