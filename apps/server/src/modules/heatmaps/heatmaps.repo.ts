import type { HeatmapCell, HeatmapSnapshot, ViewportClass } from '@app/shared';
import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { defineProvider } from '../../core/index.ts';
import { Db } from '../../database/database.provider.ts';
import { events, heatmapCells, sessions } from '../../database/schema.ts';

/** Same buckets as `viewportClass` in @app/shared, in SQL. */
const viewportOf = sql<ViewportClass>`case
  when coalesce(${sessions.viewportW}, 0) <= 0 then 'desktop'
  when ${sessions.viewportW} < 768 then 'mobile'
  when ${sessions.viewportW} < 1024 then 'tablet'
  else 'desktop' end`;

export interface Scope {
  projectId: string;
  route: string;
  viewport: ViewportClass;
  from: number;
  to: number;
}

export const HeatmapsRepo = defineProvider('HeatmapsRepo', (inject) => {
  const { db } = inject(Db);

  const summariesWhere = (s: Scope) =>
    and(
      eq(events.projectId, s.projectId),
      eq(events.type, 'interaction_summary'),
      eq(events.route, s.route),
      gte(events.ts, s.from),
      sql`${events.ts} < ${s.to}`,
      sql`${viewportOf} = ${s.viewport}`,
    );

  return {
    /** Summed cells for whole UTC days from `fromDay` to `toDay`, both included. */
    cells(s: Scope, kind: 'click' | 'move', fromDay: number, toDay: number): HeatmapCell[] {
      return db
        .select({
          x: heatmapCells.x,
          y: heatmapCells.y,
          count: sql<number>`sum(${heatmapCells.count})`,
        })
        .from(heatmapCells)
        .where(
          and(
            eq(heatmapCells.projectId, s.projectId),
            eq(heatmapCells.route, s.route),
            eq(heatmapCells.viewport, s.viewport),
            eq(heatmapCells.kind, kind),
            gte(heatmapCells.day, fromDay),
            lte(heatmapCells.day, toDay),
          ),
        )
        .groupBy(heatmapCells.x, heatmapCells.y)
        .all();
    },

    /** How many page summaries there are, and how many reached each scroll depth (10, 20 ... 100 percent). */
    scroll(s: Scope): { pages: number; reached: number[] } {
      const depth = sql`coalesce(json_extract(${events.props}, '$.scroll_max_pct'), 0)`;
      const cols = Object.fromEntries(
        Array.from({ length: 10 }, (_, i) => [
          `p${(i + 1) * 10}`,
          sql<number>`sum(case when ${depth} >= ${(i + 1) * 10} then 1 else 0 end)`,
        ]),
      );
      const row = db
        .select({ pages: sql<number>`count(*)`, ...cols })
        .from(events)
        .innerJoin(sessions, eq(sessions.id, events.sessionId))
        .where(summariesWhere(s))
        .get() as Record<string, number | null> | undefined;
      return {
        pages: row?.pages ?? 0,
        reached: Array.from({ length: 10 }, (_, i) => row?.[`p${(i + 1) * 10}`] ?? 0),
      };
    },

    /** The newest pageview of this route, at this viewport class, inside a recorded session. */
    snapshot(s: Scope): HeatmapSnapshot | null {
      const row = db
        .select({ sessionId: sessions.id, ts: events.ts, viewportW: sessions.viewportW })
        .from(events)
        .innerJoin(sessions, eq(sessions.id, events.sessionId))
        .where(
          and(
            eq(events.projectId, s.projectId),
            eq(events.type, 'pageview'),
            eq(events.route, s.route),
            gte(events.ts, s.from),
            sql`${events.ts} < ${s.to}`,
            sql`${viewportOf} = ${s.viewport}`,
            sql`${sessions.replayFirstTs} is not null and ${sessions.replayFirstTs} <= ${events.ts}`,
          ),
        )
        .orderBy(desc(events.ts))
        .limit(1)
        .get();
      return row ?? null;
    },
  };
});
