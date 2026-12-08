import type { Page, SessionSummary, UserDetail, UserSummary } from '@app/shared';
import { and, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { defineProvider } from '../../core/index.ts';
import { Db } from '../../database/database.provider.ts';
import { decodeCursor, keysetBefore, toPage } from '../../database/keyset.ts';
import { events, sessions, visitors } from '../../database/schema.ts';

interface ListRow {
  id: string;
  user_id: string | null;
  anon_id: string;
  traits: string;
  first_seen_all: number;
  last_seen_all: number;
  sessions_all: number;
  pageviews_all: number;
  errors_all: number;
}

const parseTraits = (raw: string): Record<string, unknown> => {
  try {
    const v: unknown = JSON.parse(raw);
    return typeof v === 'object' && v !== null && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
};

export const UsersRepo = defineProvider('UsersRepo', (inject) => {
  const { db } = inject(Db);

  /** All visitor rows that are the same person: same user id, or the one anonymous visitor. */
  const identityIds = (v: { id: string; projectId: string; userId: string | null }): string[] =>
    v.userId
      ? db
          .select({ id: visitors.id })
          .from(visitors)
          .where(and(eq(visitors.projectId, v.projectId), eq(visitors.userId, v.userId)))
          .all()
          .map((r) => r.id)
      : [v.id];

  return {
    /**
     * People active in [from, to), newest activity first. A person is one merged identity (a user id
     * across devices, or one anonymous visitor). Counts cover the range. The window functions pick the
     * most recent visitor row per identity and total the rest.
     */
    page(
      projectId: string,
      from: number,
      to: number,
      cursor: string | undefined,
      limit: number,
    ): Page<UserSummary> {
      const after = decodeCursor(cursor);
      const rows = db.all<ListRow>(sql`
        WITH active AS (
          SELECT visitor_id, count(*) AS sessions, sum(pageviews) AS pageviews, sum(errors) AS errors
          FROM sessions
          WHERE project_id = ${projectId} AND started_at >= ${from} AND started_at < ${to}
          GROUP BY visitor_id
        ),
        base AS (
          SELECT coalesce('u:' || v.user_id, 'a:' || v.anon_id) AS identity,
                 v.id, v.user_id, v.anon_id, v.traits, v.first_seen, v.last_seen,
                 a.sessions, a.pageviews, a.errors
          FROM visitors v JOIN active a ON a.visitor_id = v.id
          WHERE v.project_id = ${projectId}
        ),
        ranked AS (
          SELECT *,
                 row_number() OVER (PARTITION BY identity ORDER BY last_seen DESC, id DESC) AS rn,
                 min(first_seen) OVER (PARTITION BY identity) AS first_seen_all,
                 max(last_seen) OVER (PARTITION BY identity) AS last_seen_all,
                 sum(sessions) OVER (PARTITION BY identity) AS sessions_all,
                 sum(pageviews) OVER (PARTITION BY identity) AS pageviews_all,
                 sum(errors) OVER (PARTITION BY identity) AS errors_all
          FROM base
        )
        SELECT id, user_id, anon_id, traits, first_seen_all, last_seen_all,
               sessions_all, pageviews_all, errors_all
        FROM ranked
        WHERE rn = 1
          ${after ? sql`AND (last_seen_all, id) < (${after[0]}, ${after[1]})` : sql``}
        ORDER BY last_seen_all DESC, id DESC
        LIMIT ${limit + 1}
      `);
      const mapped: UserSummary[] = rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        anonId: r.anon_id,
        traits: parseTraits(r.traits),
        firstSeen: r.first_seen_all,
        lastSeen: r.last_seen_all,
        sessions: r.sessions_all,
        pageviews: r.pageviews_all,
        errors: r.errors_all,
      }));
      return toPage(mapped, limit, (u) => [u.lastSeen, u.id]);
    },

    /** All-time summary of the person this visitor id belongs to. */
    detail(visitorId: string): UserDetail | undefined {
      const visitor = db.select().from(visitors).where(eq(visitors.id, visitorId)).get();
      if (!visitor) return undefined;
      const ids = identityIds(visitor);
      const rows = db.select().from(visitors).where(inArray(visitors.id, ids)).all();
      const latest = rows.reduce((a, b) => (b.lastSeen > a.lastSeen ? b : a), rows[0]!);
      const totals = db
        .select({
          sessions: count(),
          pageviews: sql<number>`coalesce(sum(${sessions.pageviews}), 0)`,
          errors: sql<number>`coalesce(sum(${sessions.errors}), 0)`,
        })
        .from(sessions)
        .where(inArray(sessions.visitorId, ids))
        .get();
      const topRoutes = db
        .select({ route: events.route, views: count() })
        .from(events)
        .where(and(inArray(events.visitorId, ids), eq(events.type, 'pageview')))
        .groupBy(events.route)
        .orderBy(desc(count()), events.route)
        .limit(5)
        .all()
        .flatMap((r) => (r.route ? [{ route: r.route, views: r.views }] : []));
      return {
        id: latest.id,
        userId: latest.userId,
        anonId: latest.anonId,
        traits: Object.assign({}, ...rows.map((r) => r.traits)) as Record<string, unknown>,
        firstSeen: Math.min(...rows.map((r) => r.firstSeen)),
        lastSeen: latest.lastSeen,
        sessions: totals?.sessions ?? 0,
        pageviews: totals?.pageviews ?? 0,
        errors: totals?.errors ?? 0,
        topRoutes,
      };
    },

    sessionsPage(
      visitorId: string,
      cursor: string | undefined,
      limit: number,
    ): Page<SessionSummary> | undefined {
      const visitor = db.select().from(visitors).where(eq(visitors.id, visitorId)).get();
      if (!visitor) return undefined;
      const rows = db
        .select()
        .from(sessions)
        .where(
          and(
            inArray(sessions.visitorId, identityIds(visitor)),
            keysetBefore(sessions.startedAt, sessions.id, decodeCursor(cursor)),
          ),
        )
        .orderBy(desc(sessions.startedAt), desc(sessions.id))
        .limit(limit + 1)
        .all();
      const page = toPage(rows, limit, (r) => [r.startedAt, r.id]);
      return {
        items: page.items.map((s) => ({
          id: s.id,
          startedAt: s.startedAt,
          durationMs: s.durationMs,
          entryRoute: s.entryRoute,
          exitRoute: s.exitRoute,
          pageviews: s.pageviews,
          clicks: s.clicks,
          errors: s.errors,
          device: s.device,
          browser: s.browser,
          os: s.os,
          flags: s.flags,
        })),
        nextCursor: page.nextCursor,
      };
    },
  };
});
