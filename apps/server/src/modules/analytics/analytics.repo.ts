import type { RouteFlow, RouteStat } from '@app/shared';
import { and, count, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { defineProvider } from '../../core/index.ts';
import { Db } from '../../database/database.provider.ts';
import { events, sessions, visitors } from '../../database/schema.ts';
import { QUARTER_HOUR_MS } from './buckets.ts';

const int = (v: unknown) => (typeof v === 'number' ? v : 0);

export interface SessionTotals {
  sessions: number;
  users: number;
  avgSessionMs: number;
}

export const AnalyticsRepo = defineProvider('AnalyticsRepo', (inject) => {
  const { db } = inject(Db);
  return {
    sessionTotals(projectId: string, from: number, to: number): SessionTotals {
      const row = db
        .select({
          sessions: count(),
          // "Unique users are counted by merged identity": a logged-in user on two devices is one user.
          users: sql<number>`count(distinct coalesce('u:' || ${visitors.userId}, 'a:' || ${visitors.anonId}))`,
          avg: sql<number | null>`avg(${sessions.durationMs})`,
        })
        .from(sessions)
        .innerJoin(visitors, eq(visitors.id, sessions.visitorId))
        .where(
          and(
            eq(sessions.projectId, projectId),
            gte(sessions.startedAt, from),
            lt(sessions.startedAt, to),
          ),
        )
        .get();
      return {
        sessions: row?.sessions ?? 0,
        users: row?.users ?? 0,
        avgSessionMs: Math.round(row?.avg ?? 0),
      };
    },

    eventCounts(projectId: string, from: number, to: number): Record<string, number> {
      const rows = db
        .select({ type: events.type, n: count() })
        .from(events)
        .where(
          and(
            eq(events.projectId, projectId),
            gte(events.ts, from),
            lt(events.ts, to),
            inArray(events.type, ['pageview', 'error', 'request']),
          ),
        )
        .groupBy(events.type)
        .all();
      return Object.fromEntries(rows.map((r) => [r.type, r.n]));
    },

    /** Pageviews per 15-minute slot. Slot start = slot * 900000. */
    pageviewSlots(projectId: string, from: number, to: number): { slot: number; n: number }[] {
      // cast: better-sqlite3 binds JS numbers as REAL, so a bare `/ ?` divides in floating point and every row
      // becomes its own slot (correct totals, thousands of groups).
      const slot = sql<number>`cast(${events.ts} / ${QUARTER_HOUR_MS} as integer)`;
      return db
        .select({ slot, n: count() })
        .from(events)
        .where(
          and(
            eq(events.projectId, projectId),
            eq(events.type, 'pageview'),
            gte(events.ts, from),
            lt(events.ts, to),
          ),
        )
        .groupBy(slot)
        .all();
    },

    /** One row per route that had pageviews, with the other numbers filled in from the rest of the events. */
    routeStats(projectId: string, from: number, to: number, limit: number): RouteStat[] {
      const range = and(eq(events.projectId, projectId), gte(events.ts, from), lt(events.ts, to));
      const views = db
        .select({
          route: events.route,
          views: count(),
          uniques: sql<number>`count(distinct ${events.visitorId})`,
        })
        .from(events)
        .where(and(range, eq(events.type, 'pageview')))
        .groupBy(events.route)
        .orderBy(sql`count(*) desc`, events.route)
        .limit(limit)
        .all();
      const routes = views.map((v) => v.route ?? '(unknown)');
      const byRoute = <T>(rows: { route: string | null; v: T }[]) =>
        new Map(rows.map((r) => [r.route ?? '(unknown)', r.v]));
      const counts = (type: string) =>
        byRoute(
          db
            .select({ route: events.route, v: count() })
            .from(events)
            .where(and(range, eq(events.type, type)))
            .groupBy(events.route)
            .all(),
        );
      const errors = counts('error');
      const rage = counts('rage_click');
      const dead = counts('dead_click');
      const summary = byRoute(
        db
          .select({
            route: events.route,
            v: sql<{ t: number | null; s: number | null }>`json_object(
              't', avg(json_extract(${events.props}, '$.time_on_page_ms')),
              's', avg(json_extract(${events.props}, '$.scroll_max_pct')))`,
          })
          .from(events)
          .where(and(range, eq(events.type, 'interaction_summary')))
          .groupBy(events.route)
          .all()
          .map((r) => ({
            route: r.route,
            v:
              typeof r.v === 'string'
                ? (JSON.parse(r.v) as { t: number | null; s: number | null })
                : r.v,
          })),
      );
      return views.map((v, i) => {
        const route = routes[i]!;
        const s = summary.get(route);
        const e = errors.get(route) ?? 0;
        return {
          route,
          views: v.views,
          uniques: int(v.uniques),
          avgTimeMs: s?.t == null ? null : Math.round(s.t),
          avgScrollPct: s?.s == null ? null : Math.round(s.s),
          errors: e,
          errorRate: v.views > 0 ? Math.min(1, e / v.views) : 0,
          rageClicks: rage.get(route) ?? 0,
          deadClicks: dead.get(route) ?? 0,
        };
      });
    },

    entryExit(
      projectId: string,
      from: number,
      to: number,
      column: 'entry' | 'exit',
      limit: number,
    ): { route: string; count: number }[] {
      const col = column === 'entry' ? sessions.entryRoute : sessions.exitRoute;
      return db
        .select({ route: col, count: count() })
        .from(sessions)
        .where(
          and(
            eq(sessions.projectId, projectId),
            gte(sessions.startedAt, from),
            lt(sessions.startedAt, to),
            sql`${col} is not null`,
          ),
        )
        .groupBy(col)
        .orderBy(sql`count(*) desc`, col)
        .limit(limit)
        .all()
        .map((r) => ({ route: r.route ?? '', count: r.count }));
    },

    /** Moves from one page to the next within a session. A reload of the same page is not a move. */
    flow(projectId: string, from: number, to: number, limit: number): RouteFlow[] {
      return db.all<RouteFlow>(sql`
        WITH seq AS (
          SELECT route AS "to",
                 lag(route) OVER (PARTITION BY session_id ORDER BY ts, id) AS "from"
          FROM events
          WHERE project_id = ${projectId} AND type = 'pageview'
            AND ts >= ${from} AND ts < ${to} AND route IS NOT NULL
        )
        SELECT "from", "to", count(*) AS count FROM seq
        WHERE "from" IS NOT NULL AND "from" <> "to"
        GROUP BY "from", "to"
        ORDER BY count DESC, "from", "to"
        LIMIT ${limit}`);
    },

    sessionSlots(projectId: string, from: number, to: number): { slot: number; n: number }[] {
      const slot = sql<number>`cast(${sessions.startedAt} / ${QUARTER_HOUR_MS} as integer)`;
      return db
        .select({ slot, n: count() })
        .from(sessions)
        .where(
          and(
            eq(sessions.projectId, projectId),
            gte(sessions.startedAt, from),
            lt(sessions.startedAt, to),
          ),
        )
        .groupBy(slot)
        .all();
    },
  };
});
