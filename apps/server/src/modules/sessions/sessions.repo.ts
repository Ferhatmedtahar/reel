import type {
  Page,
  SessionBehavior,
  SessionDetail,
  SessionListItem,
  SessionListQuery,
  TimelineItem,
  TimelineKind,
} from '@app/shared';
import { and, eq, gte, inArray, isNotNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { defineProvider } from '../../core/index.ts';
import { Db, type AppDb } from '../../database/database.provider.ts';
import { decodeCursor, keysetBefore, toPage } from '../../database/keyset.ts';
import {
  errorOccurrences,
  events,
  logs,
  requests,
  sessions,
  visitors,
} from '../../database/schema.ts';

/** The timeline is bounded: a very long session shows its first events, never an unbounded response. */
export const TIMELINE_LIMIT = 1000;
/** A server request this slow shows in the session timeline even when it succeeded. */
const SLOW_SERVER_MS = 1000;

const cols = {
  id: sessions.id,
  projectId: sessions.projectId,
  startedAt: sessions.startedAt,
  endedAt: sessions.endedAt,
  durationMs: sessions.durationMs,
  entryRoute: sessions.entryRoute,
  exitRoute: sessions.exitRoute,
  pageviews: sessions.pageviews,
  clicks: sessions.clicks,
  errors: sessions.errors,
  rageClicks: sessions.rageClicks,
  deadClicks: sessions.deadClicks,
  device: sessions.device,
  browser: sessions.browser,
  os: sessions.os,
  viewportW: sessions.viewportW,
  viewportH: sessions.viewportH,
  replayFirstTs: sessions.replayFirstTs,
  replayBytes: sessions.replayBytes,
  flags: sessions.flags,
  userId: visitors.userId,
  anonId: visitors.anonId,
};

type Row = Omit<typeof sessions.$inferSelect, 'visitorId'> & {
  userId: string | null;
  anonId: string;
};

const toItem = (r: Row): SessionListItem => ({
  id: r.id,
  startedAt: r.startedAt,
  durationMs: r.durationMs,
  entryRoute: r.entryRoute,
  pageviews: r.pageviews,
  errors: r.errors,
  rageClicks: r.rageClicks,
  userId: r.userId,
  anonId: r.anonId,
  device: r.device,
  browser: r.browser,
  os: r.os,
  hasReplay: r.replayFirstTs !== null,
  flags: r.flags,
});

const isStringMap = (v: unknown): v is Record<string, string> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** The captured headers and bodies of a `request` event, if the project kept any. */
function detailOf(props: Record<string, unknown>): TimelineItem['detail'] {
  const d: NonNullable<TimelineItem['detail']> = {};
  if (isStringMap(props.req_headers)) d.reqHeaders = props.req_headers;
  if (isStringMap(props.res_headers)) d.resHeaders = props.res_headers;
  if (typeof props.req_body === 'string') d.reqBody = props.req_body;
  if (typeof props.res_body === 'string') d.resBody = props.res_body;
  return Object.keys(d).length > 0 ? d : undefined;
}

const str = (v: unknown, max = 160): string => (typeof v === 'string' ? v.slice(0, max) : '');

function labelOf(type: string, route: string, props: Record<string, unknown>): string {
  switch (type) {
    case 'pageview':
      return route;
    case 'error':
      return str(props.message) || str(props.name) || 'Error';
    case 'request':
      return `${str(props.method, 12) || 'GET'} ${str(props.target) || route} ${Number(props.status) || 0}`;
    case 'rage_click':
      return `Rage click on ${route}`;
    case 'dead_click':
      return `Dead click on ${route}`;
    default:
      return str(props.name) || type;
  }
}

/** Mouse and attention figures: the session's per-page summaries added up. */
function behaviorOf(db: AppDb, sessionId: string): SessionBehavior {
  const rows = db
    .select({ props: events.props })
    .from(events)
    .where(and(eq(events.sessionId, sessionId), eq(events.type, 'interaction_summary')))
    .limit(500)
    .all();
  const out: SessionBehavior = {
    scrollMaxPct: 0,
    moveDistancePx: 0,
    moveDirectionChanges: 0,
    idleMs: 0,
    timeToFirstClickMs: null,
    hoverDwell: [],
  };
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const dwell = new Map<string, number>();
  for (const { props: p } of rows) {
    out.scrollMaxPct = Math.max(out.scrollMaxPct, num(p.scroll_max_pct));
    out.moveDistancePx += num(p.move_distance_px);
    out.moveDirectionChanges += num(p.move_direction_changes);
    out.idleMs += num(p.idle_ms);
    const first = p.time_to_first_click_ms;
    if (typeof first === 'number' && Number.isFinite(first)) {
      out.timeToFirstClickMs = Math.min(out.timeToFirstClickMs ?? Infinity, first);
    }
    if (Array.isArray(p.hover_dwell)) {
      for (const d of p.hover_dwell.slice(0, 5) as { selector?: unknown; ms?: unknown }[]) {
        if (typeof d?.selector === 'string')
          dwell.set(
            d.selector.slice(0, 300),
            (dwell.get(d.selector.slice(0, 300)) ?? 0) + num(d.ms),
          );
      }
    }
  }
  out.hoverDwell = [...dwell]
    .map(([selector, ms]) => ({ selector, ms }))
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 5);
  return out;
}

export const SessionsRepo = defineProvider('SessionsRepo', (inject) => {
  const { db } = inject(Db);
  const base = () =>
    db.select(cols).from(sessions).innerJoin(visitors, eq(visitors.id, sessions.visitorId));
  return {
    findBasic(id: string): { id: string; projectId: string } | undefined {
      return db
        .select({ id: sessions.id, projectId: sessions.projectId })
        .from(sessions)
        .where(eq(sessions.id, id))
        .get();
    },

    page(q: SessionListQuery): Page<SessionListItem> {
      const after = decodeCursor(q.cursor);
      const where: (SQL | undefined)[] = [
        eq(sessions.projectId, q.projectId),
        gte(sessions.startedAt, q.from),
        lt(sessions.startedAt, q.to),
        keysetBefore(sessions.startedAt, sessions.id, after),
      ];
      if (q.hasReplay === true) where.push(sql`${sessions.replayFirstTs} is not null`);
      if (q.hasReplay === false) where.push(sql`${sessions.replayFirstTs} is null`);
      if (q.hasErrors) where.push(sql`${sessions.errors} > 0`);
      if (q.visitorId) where.push(eq(sessions.visitorId, q.visitorId));
      if (q.flag)
        where.push(
          sql`exists (select 1 from json_each(${sessions.flags}) where value = ${q.flag})`,
        );
      const rows = base()
        .where(and(...where))
        .orderBy(sql`${sessions.startedAt} desc, ${sessions.id} desc`)
        .limit(q.limit + 1)
        .all();
      return toPage(rows.map(toItem), q.limit, (s) => [s.startedAt, s.id]);
    },

    detail(id: string): SessionDetail | undefined {
      const r = base().where(eq(sessions.id, id)).get();
      return r
        ? {
            ...toItem(r),
            projectId: r.projectId,
            endedAt: r.endedAt,
            exitRoute: r.exitRoute,
            clicks: r.clicks,
            deadClicks: r.deadClicks,
            os: r.os,
            viewportW: r.viewportW,
            viewportH: r.viewportH,
            replayFirstTs: r.replayFirstTs,
            replayBytes: r.replayBytes,
            behavior: behaviorOf(db, id),
          }
        : undefined;
    },

    /**
     * Pageviews, errors, failed requests, frustration clicks, custom events and console output, plus the
     * backend side of the session: server errors, failed or slow server requests and server logs that share
     * a trace id with one of the session's browser requests. Oldest first, at most TIMELINE_LIMIT items.
     */
    timeline(sessionId: string): TimelineItem[] {
      const browser = this.browserTimeline(sessionId);
      const backend = this.backendTimeline(sessionId);
      if (backend.length === 0) return browser;
      return [...browser, ...backend]
        .sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1))
        .slice(0, TIMELINE_LIMIT);
    },

    backendTimeline(sessionId: string): TimelineItem[] {
      const session = db
        .select({ projectId: sessions.projectId })
        .from(sessions)
        .where(eq(sessions.id, sessionId))
        .get();
      if (!session) return [];
      const traceIds = db
        .selectDistinct({ id: requests.traceId })
        .from(requests)
        .where(
          and(
            eq(requests.sessionId, sessionId),
            eq(requests.source, 'browser'),
            isNotNull(requests.traceId),
          ),
        )
        .limit(TIMELINE_LIMIT)
        .all()
        .map((r) => r.id!);
      const byTrace = traceIds.length > 0;
      const items: TimelineItem[] = [];

      if (byTrace) {
        for (const r of db
          .select()
          .from(requests)
          .where(
            and(
              eq(requests.projectId, session.projectId),
              eq(requests.source, 'server'),
              inArray(requests.traceId, traceIds),
              or(
                gte(requests.status, 400),
                eq(requests.status, 0),
                gte(requests.durationMs, SLOW_SERVER_MS),
              ),
            ),
          )
          .limit(TIMELINE_LIMIT)
          .all()) {
          items.push({
            id: r.id,
            kind: 'server_request',
            ts: r.ts,
            label: `${r.method} ${r.route} ${r.status} · ${r.durationMs} ms`,
            issueId: null,
          });
        }
        for (const o of db
          .select()
          .from(errorOccurrences)
          .where(
            and(eq(errorOccurrences.source, 'server'), inArray(errorOccurrences.traceId, traceIds)),
          )
          .limit(TIMELINE_LIMIT)
          .all()) {
          items.push({
            id: o.id,
            kind: 'server_error',
            ts: o.ts,
            label: o.message,
            issueId: o.issueId,
          });
        }
      }

      const sessionLogs = eq(logs.sessionId, sessionId);
      const traceLogs = byTrace
        ? and(eq(logs.projectId, session.projectId), inArray(logs.traceId, traceIds))
        : undefined;
      for (const l of db
        .select()
        .from(logs)
        .where(traceLogs ? or(sessionLogs, traceLogs) : sessionLogs)
        .limit(TIMELINE_LIMIT)
        .all()) {
        items.push({
          id: l.id,
          kind: 'log',
          ts: l.ts,
          label: `${l.source === 'server' ? 'server ' : ''}${l.level}: ${l.message}`,
          issueId: null,
        });
      }
      return items;
    },

    browserTimeline(sessionId: string): TimelineItem[] {
      const rows = db
        .select({
          id: events.id,
          type: events.type,
          ts: events.ts,
          route: events.route,
          props: events.props,
          issueId: errorOccurrences.issueId,
        })
        .from(events)
        .leftJoin(errorOccurrences, eq(errorOccurrences.id, events.id))
        .where(
          and(
            eq(events.sessionId, sessionId),
            sql`(${events.type} in ('pageview','error','rage_click','dead_click','custom')
              or (${events.type} = 'request' and (
                coalesce(json_extract(${events.props}, '$.status'), 0) = 0
                or coalesce(json_extract(${events.props}, '$.status'), 0) >= 400
                or json_extract(${events.props}, '$.req_headers') is not null
                or json_extract(${events.props}, '$.res_headers') is not null
                or json_extract(${events.props}, '$.req_body') is not null
                or json_extract(${events.props}, '$.res_body') is not null)))`,
          ),
        )
        .orderBy(sql`${events.ts} asc, ${events.id} asc`)
        .limit(TIMELINE_LIMIT)
        .all();
      return rows.map((r) => ({
        id: r.id,
        kind: r.type as TimelineKind,
        ts: r.ts,
        label: labelOf(r.type, r.route ?? '', r.props),
        issueId: r.issueId ?? null,
        ...(r.type === 'request' && detailOf(r.props) ? { detail: detailOf(r.props) } : {}),
      }));
    },
  };
});
