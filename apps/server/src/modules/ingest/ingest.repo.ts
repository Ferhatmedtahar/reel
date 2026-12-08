import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { newId } from '../../common/ids.ts';
import { normalizeRoute, viewportClass, type LogLevel } from '@app/shared';
import { defineProvider } from '../../core/index.ts';
import { Db, type AppDb } from '../../database/database.provider.ts';
import { events, heatmapCells, logs, requests, sessions, visitors } from '../../database/schema.ts';
import { parseCells, utcDay } from './cells.ts';
import { logLevel, logMessage } from './log-text.ts';
import { computeFlags } from './flags.ts';

export interface StoredEvent {
  id: string;
  type: string;
  ts: number;
  url: string;
  route: string;
  props: Record<string, unknown>;
}

export interface ServerRequestRow {
  id: string;
  ts: number;
  traceId: string | null;
  requestId: string | null;
  method: string;
  route: string;
  status: number;
  durationMs: number;
}

export interface LogRow {
  id: string;
  ts: number;
  traceId: string | null;
  sessionId: string | null;
  source: 'browser' | 'server';
  level: LogLevel;
  message: string;
  attrs: Record<string, unknown>;
  route: string | null;
}

export interface WriteInput {
  projectId: string;
  anonId: string;
  userId: string | null;
  traits: Record<string, unknown>;
  /** Already namespaced by project, so another project can never write into this session. */
  sessionId: string;
  ua: { device: string; browser: string; os: string };
  viewport?: { w: number; h: number };
  /** Sorted by `ts`, never empty. */
  events: StoredEvent[];
}

export interface WriteResult {
  visitorId: string;
  /** Only the events that were really new. A retried batch returns an empty list. */
  inserted: StoredEvent[];
  /** This batch opened the session. */
  newSession: boolean;
}

const str = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v ? v.slice(0, max) : null;

/** A `request` event becomes one row. Bad props are stored as safe defaults, never rejected. */
function insertRequest(tx: Pick<AppDb, 'insert'>, input: WriteInput, e: StoredEvent): void {
  const p = e.props;
  const status = Number(p.status);
  const duration = Number(p.duration_ms);
  tx.insert(requests)
    .values({
      id: e.id,
      projectId: input.projectId,
      sessionId: input.sessionId,
      requestId: str(p.request_id, 64),
      traceId: str(p.trace_id, 64),
      source: 'browser',
      method: (str(p.method, 12) ?? 'GET').toUpperCase(),
      route: normalizeRoute(str(p.target, 2048) ?? e.url),
      status: Number.isFinite(status) ? Math.max(0, Math.min(999, Math.round(status))) : 0,
      durationMs: Number.isFinite(duration) ? Math.max(0, Math.round(duration)) : 0,
      ts: e.ts,
    })
    .onConflictDoNothing()
    .run();
}

/** A browser `log` event (console output) becomes one row in `logs`, scrubbed like a server log. */
function insertLog(tx: Pick<AppDb, 'insert'>, input: WriteInput, e: StoredEvent): void {
  tx.insert(logs)
    .values({
      id: e.id,
      projectId: input.projectId,
      sessionId: input.sessionId,
      traceId: null,
      source: 'browser',
      level: logLevel(e.props.level),
      message: logMessage(typeof e.props.message === 'string' ? e.props.message : ''),
      attrs: {},
      route: e.route,
      ts: e.ts,
    })
    .onConflictDoNothing()
    .run();
}

/** Sums a page summary's heatmap cells. Only runs for newly stored summaries, so a retry adds nothing. */
function addCells(tx: Pick<AppDb, 'insert'>, input: WriteInput, e: StoredEvent): void {
  const base = {
    projectId: input.projectId,
    route: e.route,
    viewport: viewportClass(input.viewport?.w),
    day: utcDay(e.ts),
  };
  for (const kind of ['click', 'move'] as const) {
    for (const [x, y, count] of parseCells(e.props[`${kind}_cells`])) {
      tx.insert(heatmapCells)
        .values({ ...base, kind, x, y, count })
        .onConflictDoUpdate({
          target: [
            heatmapCells.projectId,
            heatmapCells.route,
            heatmapCells.viewport,
            heatmapCells.kind,
            heatmapCells.day,
            heatmapCells.x,
            heatmapCells.y,
          ],
          set: { count: sql`${heatmapCells.count} + excluded.count` },
        })
        .run();
    }
  }
}

/** A session's trail is bounded so one runaway session cannot make every batch slow. */
const TRAIL_LIMIT = 5000;

/** Recomputes the pattern flags of one session from its events. Runs inside the batch's transaction. */
function refreshFlags(tx: Pick<AppDb, 'select' | 'update'>, sessionId: string): void {
  const counters = tx
    .select({ rage: sessions.rageClicks, dead: sessions.deadClicks })
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .get();
  if (!counters) return;
  const trail = tx
    .select({ type: events.type, ts: events.ts, route: events.route })
    .from(events)
    .where(
      and(eq(events.sessionId, sessionId), inArray(events.type, ['pageview', 'click', 'error'])),
    )
    .orderBy(asc(events.ts), asc(events.id))
    .limit(TRAIL_LIMIT)
    .all();
  const summaries = tx
    .select({ props: events.props })
    .from(events)
    .where(and(eq(events.sessionId, sessionId), eq(events.type, 'interaction_summary')))
    .limit(500)
    .all()
    .map((r) => r.props);
  const flags = computeFlags({
    rageClicks: counters.rage,
    deadClicks: counters.dead,
    trail,
    summaries,
  });
  tx.update(sessions).set({ flags }).where(eq(sessions.id, sessionId)).run();
}

export const IngestRepo = defineProvider('IngestRepo', (inject) => {
  const { db } = inject(Db);
  return {
    /**
     * One short transaction per batch (SQLite has one writer). Events are idempotent by id, and session
     * counters only count rows that were really inserted, so a retried batch changes nothing.
     * Also files `request` events into the requests table. Returns the newly stored events.
     */
    write(input: WriteInput): WriteResult {
      const first = input.events[0]!;
      const last = input.events.at(-1)!;
      return db.transaction((tx) => {
        let visitor = tx
          .select()
          .from(visitors)
          .where(and(eq(visitors.projectId, input.projectId), eq(visitors.anonId, input.anonId)))
          .get();
        if (!visitor) {
          visitor = {
            id: newId(),
            projectId: input.projectId,
            anonId: input.anonId,
            userId: input.userId,
            traits: input.traits,
            firstSeen: first.ts,
            lastSeen: last.ts,
          };
          tx.insert(visitors).values(visitor).run();
        } else {
          tx.update(visitors)
            .set({
              userId: input.userId ?? visitor.userId,
              traits: { ...visitor.traits, ...input.traits },
              firstSeen: Math.min(visitor.firstSeen, first.ts),
              lastSeen: Math.max(visitor.lastSeen, last.ts),
            })
            .where(eq(visitors.id, visitor.id))
            .run();
        }

        const entry = input.events.find((e) => e.type === 'pageview') ?? first;
        const newSession =
          tx
            .insert(sessions)
            .values({
              id: input.sessionId,
              projectId: input.projectId,
              visitorId: visitor.id,
              startedAt: first.ts,
              endedAt: last.ts,
              entryRoute: entry.route,
              device: input.ua.device,
              browser: input.ua.browser,
              os: input.ua.os,
              viewportW: input.viewport?.w,
              viewportH: input.viewport?.h,
            })
            .onConflictDoNothing()
            .run().changes > 0;

        const added = { pageviews: 0, clicks: 0, errors: 0, rage: 0, dead: 0, total: 0 };
        const fresh: StoredEvent[] = [];
        let lastPageview: StoredEvent | undefined;
        for (const e of input.events) {
          const inserted = tx
            .insert(events)
            .values({
              id: e.id,
              projectId: input.projectId,
              sessionId: input.sessionId,
              visitorId: visitor.id,
              type: e.type,
              ts: e.ts,
              url: e.url,
              route: e.route,
              props: e.props,
            })
            .onConflictDoNothing()
            .run().changes;
          if (!inserted) continue;
          added.total += 1;
          fresh.push(e);
          if (e.type === 'request') insertRequest(tx, input, e);
          if (e.type === 'interaction_summary') addCells(tx, input, e);
          if (e.type === 'log') insertLog(tx, input, e);
          if (e.type === 'pageview') {
            added.pageviews += 1;
            lastPageview = e;
          } else if (e.type === 'click') added.clicks += 1;
          else if (e.type === 'error') added.errors += 1;
          else if (e.type === 'rage_click') added.rage += 1;
          else if (e.type === 'dead_click') added.dead += 1;
        }

        if (added.total > 0) {
          const ended = sql`max(coalesce(${sessions.endedAt}, 0), ${last.ts})`;
          tx.update(sessions)
            .set({
              startedAt: sql`min(${sessions.startedAt}, ${first.ts})`,
              endedAt: ended,
              durationMs: sql`${ended} - min(${sessions.startedAt}, ${first.ts})`,
              pageviews: sql`${sessions.pageviews} + ${added.pageviews}`,
              clicks: sql`${sessions.clicks} + ${added.clicks}`,
              errors: sql`${sessions.errors} + ${added.errors}`,
              rageClicks: sql`${sessions.rageClicks} + ${added.rage}`,
              deadClicks: sql`${sessions.deadClicks} + ${added.dead}`,
              ...(lastPageview
                ? {
                    exitRoute: sql`case when ${lastPageview.ts} >= coalesce(${sessions.endedAt}, 0)
                      then ${lastPageview.route} else coalesce(${sessions.exitRoute}, ${lastPageview.route}) end`,
                  }
                : {}),
            })
            .where(eq(sessions.id, input.sessionId))
            .run();
        }
        if (added.total > 0) refreshFlags(tx, input.sessionId);
        return { visitorId: visitor.id, inserted: fresh, newSession };
      });
    },
    /**
     * One transaction for a backend batch. Rows are keyed by event id, so a retried batch inserts nothing.
     * Returns only the rows that were new.
     */
    writeServer(
      projectId: string,
      reqs: ServerRequestRow[],
      logRows: LogRow[],
    ): { requests: ServerRequestRow[]; logs: LogRow[] } {
      return db.transaction((tx) => {
        const fresh = { requests: [] as ServerRequestRow[], logs: [] as LogRow[] };
        for (const r of reqs) {
          const n = tx
            .insert(requests)
            .values({ ...r, projectId, sessionId: null, source: 'server' })
            .onConflictDoNothing()
            .run().changes;
          if (n) fresh.requests.push(r);
        }
        for (const l of logRows) {
          const n = tx
            .insert(logs)
            .values({ ...l, projectId })
            .onConflictDoNothing()
            .run().changes;
          if (n) fresh.logs.push(l);
        }
        return fresh;
      });
    },
  };
});
