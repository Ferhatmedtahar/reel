import {
  HEATMAP_COLUMNS,
  HEATMAP_ROW_PX,
  ISSUE_STATUSES,
  LOG_LEVELS,
  SESSION_FLAGS,
  VIEWPORT_CLASSES,
} from '@app/shared';
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { AppException } from '../../core/index.ts';
import type { McpReads } from './mcp.service.ts';

const DAY = 86_400_000;
const MAX_TEXT = 100_000;

/** Thrown when a token asks for a project it was not granted. Audited as `denied`. */
export class AccessDenied extends Error {}

/** What a tool may do on behalf of the caller. Every read goes through `project()` or an `own*()` check. */
export interface ToolScope {
  /** Throws AccessDenied unless the token covers this project. */
  project(projectId: string): void;
  allowedProjects(): string[];
}

type Json = object;
type Runner = (args: Record<string, unknown>) => Json;

export interface ToolDef {
  name: string;
  title: string;
  description: string;
  input: z.ZodObject;
  /** Which argument names the project, for the audit log. */
  projectArg?: string;
  run: Runner;
}

const iso = (ms: number | null | undefined) => (ms ? new Date(ms).toISOString() : null);

/** `since`/`until` as ISO dates or datetimes; default the last 7 days. */
export function rangeOf(args: { since?: string; until?: string }, now = Date.now()) {
  const parse = (v: string | undefined, name: string) => {
    if (v === undefined) return undefined;
    const t = Date.parse(v);
    if (Number.isNaN(t)) throw new AppException(400, 'bad_request', `${name} is not a valid date`);
    return t;
  };
  const to = parse(args.until, 'until') ?? now;
  const from = parse(args.since, 'since') ?? to - 7 * DAY;
  if (from >= to) throw new AppException(400, 'bad_request', 'since must be before until');
  if (to - from > 366 * DAY)
    throw new AppException(400, 'bad_request', 'The range is at most 366 days');
  return { from, to };
}

const projectId = z.string().min(1).max(64).describe('Project id, from list_projects.');
const since = z
  .string()
  .max(40)
  .optional()
  .describe('Start, ISO 8601 date or datetime (UTC). Default: 7 days before `until`.');
const until = z.string().max(40).optional().describe('End, ISO 8601. Default: now.');
const limit = z.number().int().min(1).max(200).default(50).describe('Rows per page, 1 to 200.');
const cursor = z
  .string()
  .max(512)
  .optional()
  .describe('`nextCursor` from the previous page, to get the next one.');

/**
 * The read-only tool set. `reads` is a bag of service calls (see McpService); every tool checks the token's
 * projects through `scope` before it reads anything.
 */
export function defineTools(reads: McpReads, scope: ToolScope): ToolDef[] {
  const sessionProject = (id: string) => {
    const p = reads.projectOfSession(id);
    if (!p) throw new AppException(404, 'not_found', 'Session not found');
    scope.project(p);
    return p;
  };
  const issueProject = (id: string) => {
    const issue = reads.issue(id);
    scope.project(issue.projectId);
    return issue;
  };

  return [
    {
      name: 'list_projects',
      title: 'List projects',
      description:
        'The projects this token may read. Start here: every other tool needs a project id.',
      input: z.object({}),
      run: () => reads.projects().filter((p) => scope.allowedProjects().includes(p.id)),
    },
    {
      name: 'get_overview',
      title: 'Project overview',
      description:
        'Totals for a period: users, sessions, page views, requests, errors, plus a daily series.',
      input: z.object({ projectId, since, until }),
      projectArg: 'projectId',
      run: (a) => reads.overview({ projectId: a.projectId as string, ...rangeOf(a), tz: 'UTC' }),
    },
    {
      name: 'search_sessions',
      title: 'Search sessions',
      description:
        'Visits, newest first, with duration, pages, errors and behaviour flags. Filter by errors, recording, ' +
        'frustration pattern or person (`visitorId` from find_users). Each has a `url` to watch it.',
      input: z.object({
        projectId,
        since,
        until,
        hasErrors: z.boolean().optional(),
        hasReplay: z.boolean().optional(),
        pattern: z
          .enum(SESSION_FLAGS)
          .optional()
          .describe('Only sessions showing this frustration pattern.'),
        visitorId: z.string().max(64).optional(),
        limit,
        cursor,
      }),
      projectArg: 'projectId',
      run: (a) => {
        const page = reads.sessions({
          projectId: a.projectId as string,
          ...rangeOf(a),
          hasErrors: a.hasErrors as boolean | undefined,
          hasReplay: a.hasReplay as boolean | undefined,
          flag: a.pattern as (typeof SESSION_FLAGS)[number] | undefined,
          visitorId: a.visitorId as string | undefined,
          limit: a.limit as number,
          cursor: a.cursor as string | undefined,
        });
        return {
          items: page.items.map((s) => ({
            ...s,
            startedAt: iso(s.startedAt),
            url: reads.link(`/sessions/${encodeURIComponent(s.id)}`),
          })),
          nextCursor: page.nextCursor,
        };
      },
    },
    {
      name: 'get_session',
      title: 'Session details',
      description:
        'One session: device, routes, counts, behaviour (scroll, idle, mouse) and pattern flags.',
      input: z.object({ sessionId: z.string().min(1).max(128) }),
      run: (a) => {
        sessionProject(a.sessionId as string);
        const s = reads.session(a.sessionId as string);
        return {
          ...s,
          startedAt: iso(s.startedAt),
          endedAt: iso(s.endedAt),
          url: reads.link(`/sessions/${encodeURIComponent(s.id)}`),
        };
      },
    },
    {
      name: 'get_session_timeline',
      title: 'Session timeline',
      description:
        'What happened in a session, in order: pages, errors, failed requests, rage and dead clicks, console ' +
        'output, and the backend side (server errors, failed or slow server requests, server logs) linked by ' +
        'trace id. Each item has a `url` that opens the recording at that moment.',
      input: z.object({ sessionId: z.string().min(1).max(128) }),
      run: (a) => {
        const id = a.sessionId as string;
        sessionProject(id);
        return reads.timeline(id).map((i) => ({
          ...i,
          at: iso(i.ts),
          url: reads.link(`/sessions/${encodeURIComponent(id)}?at=${i.ts}`),
        }));
      },
    },
    {
      name: 'get_session_story',
      title: 'Session story (what the user saw)',
      description:
        'A session told as text, in order: pages loaded, what was clicked (by label), which fields were typed ' +
        'in (never the values), text and alerts that appeared or closed, merged with errors, failed requests, ' +
        'console and backend items. Read from the recording, so it shows what the user saw, not only what was ' +
        "logged. Masked text stays `*`. Changes made only with CSS (no new text) do not show: open a line's " +
        '`url` to watch that moment. Without a recording, it falls back to the timeline and says so in `notes`.',
      input: z.object({ sessionId: z.string().min(1).max(128) }),
      run: (a) => {
        const id = a.sessionId as string;
        sessionProject(id);
        const s = reads.story(id);
        return {
          sessionId: id,
          recorded: s.recorded,
          startedAt: iso(s.startTs),
          url: reads.link(`/sessions/${encodeURIComponent(id)}`),
          lines: s.lines.map((l) => ({
            offset: l.offset,
            at: iso(l.ts),
            kind: l.kind,
            text: l.text,
            url: reads.link(`/sessions/${encodeURIComponent(id)}?at=${l.ts}`),
          })),
          cut: s.cut,
          notes: s.notes,
        };
      },
    },
    {
      name: 'get_page_text_at',
      title: 'Page text at a moment',
      description:
        'What the page showed at one moment of a recording, as text: URL, title, headings, alerts, buttons, ' +
        'links, form fields by label (never their values), then the visible text (up to 20 kB). Give `at` ' +
        "(ISO time, e.g. a timeline item's `at`) or `offsetSeconds` from the start of the recording.",
      input: z.object({
        sessionId: z.string().min(1).max(128),
        at: z.string().max(40).optional().describe('ISO 8601 time inside the session.'),
        offsetSeconds: z
          .number()
          .min(0)
          .max(86_400)
          .optional()
          .describe('Seconds from the start of the recording, instead of `at`.'),
      }),
      run: (a) => {
        const id = a.sessionId as string;
        sessionProject(id);
        let ts: number;
        if (typeof a.at === 'string') {
          ts = Date.parse(a.at);
          if (Number.isNaN(ts))
            throw new AppException(400, 'bad_request', 'at is not a valid date');
        } else if (typeof a.offsetSeconds === 'number') {
          const start = reads.replayStart(id);
          if (start === null)
            throw new AppException(
              404,
              'not_found',
              'This session has no recording (not sampled, or removed by retention)',
            );
          ts = start + Math.round(a.offsetSeconds * 1000);
        } else {
          throw new AppException(400, 'bad_request', 'Give `at` or `offsetSeconds`');
        }
        const { ts: when, ...page } = reads.pageTextAt(id, ts);
        return {
          at: iso(when),
          ...page,
          replayUrl: reads.link(`/sessions/${encodeURIComponent(id)}?at=${when}`),
        };
      },
    },
    {
      name: 'list_issues',
      title: 'List error issues',
      description:
        'Grouped errors (browser and backend), most recently seen first, with counts and users affected.',
      input: z.object({
        projectId,
        status: z.enum(ISSUE_STATUSES).optional(),
        since,
        until,
        limit,
        cursor,
      }),
      projectArg: 'projectId',
      run: (a) => {
        const page = reads.issues({
          projectId: a.projectId as string,
          status: a.status as (typeof ISSUE_STATUSES)[number] | undefined,
          ...rangeOf(a),
          limit: a.limit as number,
          cursor: a.cursor as string | undefined,
        });
        return {
          items: page.items.map((i) => ({
            ...i,
            firstSeen: iso(i.firstSeen),
            lastSeen: iso(i.lastSeen),
            url: reads.link(`/errors/${i.id}`),
          })),
          nextCursor: page.nextCursor,
        };
      },
    },
    {
      name: 'get_issue',
      title: 'Issue details',
      description:
        'One issue with its newest occurrence (message, stack, route, session) and alerts sent.',
      input: z.object({ issueId: z.string().min(1).max(64) }),
      run: (a) => {
        const issue = issueProject(a.issueId as string);
        return { ...issue, url: reads.link(`/errors/${issue.id}`) };
      },
    },
    {
      name: 'list_issue_occurrences',
      title: 'Issue occurrences',
      description:
        'Each time an issue happened, newest first, with stack, route, trace id and the session to watch.',
      input: z.object({ issueId: z.string().min(1).max(64), limit, cursor }),
      run: (a) => {
        issueProject(a.issueId as string);
        const page = reads.occurrences(a.issueId as string, {
          limit: a.limit as number,
          cursor: a.cursor as string | undefined,
        });
        return {
          items: page.items.map((o) => ({
            ...o,
            at: iso(o.ts),
            url: o.sessionId
              ? reads.link(`/sessions/${encodeURIComponent(o.sessionId)}?at=${o.ts}`)
              : null,
          })),
          nextCursor: page.nextCursor,
        };
      },
    },
    {
      name: 'list_failed_requests',
      title: 'Failed requests',
      description:
        'HTTP requests that failed (status 400 and up, or no response), from browsers and backends, newest first.',
      input: z.object({
        projectId,
        since,
        until,
        source: z.enum(['browser', 'server']).optional(),
        route: z.string().max(512).optional().describe('Only routes containing this text.'),
        limit,
        cursor,
      }),
      projectArg: 'projectId',
      run: (a) => {
        const page = reads.failedRequests(
          a.projectId as string,
          {
            ...rangeOf(a),
            source: a.source as 'browser' | 'server' | undefined,
            route: a.route as string | undefined,
          },
          a.cursor as string | undefined,
          a.limit as number,
        );
        return {
          items: page.items.map((r) => ({
            id: r.id,
            at: iso(r.ts),
            source: r.source,
            method: r.method,
            route: r.route,
            status: r.status,
            durationMs: r.durationMs,
            traceId: r.traceId,
            sessionId: r.sessionId,
          })),
          nextCursor: page.nextCursor,
        };
      },
    },
    {
      name: 'search_logs',
      title: 'Search logs',
      description:
        'Browser console output and backend logs, newest first. Filter by level, text, source, session or trace. ' +
        'Emails, card numbers and keys were removed before storage.',
      input: z.object({
        projectId,
        since,
        until,
        minLevel: z.enum(LOG_LEVELS).optional(),
        text: z.string().max(200).optional().describe('Only messages containing this text.'),
        source: z.enum(['browser', 'server']).optional(),
        sessionId: z.string().max(128).optional(),
        traceId: z.string().max(64).optional(),
        limit,
        cursor,
      }),
      projectArg: 'projectId',
      run: (a) => {
        const page = reads.logs(
          a.projectId as string,
          {
            ...rangeOf(a),
            minLevel: a.minLevel as (typeof LOG_LEVELS)[number] | undefined,
            text: a.text as string | undefined,
            source: a.source as 'browser' | 'server' | undefined,
            sessionId: a.sessionId as string | undefined,
            traceId: a.traceId as string | undefined,
          },
          a.cursor as string | undefined,
          a.limit as number,
        );
        return {
          items: page.items.map((l) => ({
            id: l.id,
            at: iso(l.ts),
            source: l.source,
            level: l.level,
            message: l.message,
            attrs: l.attrs,
            route: l.route,
            sessionId: l.sessionId,
            traceId: l.traceId,
          })),
          nextCursor: page.nextCursor,
        };
      },
    },
    {
      name: 'get_trace',
      title: 'Trace',
      description:
        'Everything sharing one trace id (32 hex): the browser request, backend requests, backend and browser ' +
        'errors with stacks, and logs, oldest first, plus the session to watch.',
      input: z.object({ projectId, traceId: z.string().regex(/^[0-9a-f]{32}$/) }),
      projectArg: 'projectId',
      run: (a) => {
        const t = reads.trace(a.projectId as string, a.traceId as string);
        const sessionId =
          t.requests.find((r) => r.sessionId)?.sessionId ??
          t.errors.find((e) => e.sessionId)?.sessionId ??
          null;
        return {
          sessionId,
          url: sessionId ? reads.link(`/sessions/${encodeURIComponent(sessionId)}`) : null,
          requests: t.requests.map((r) => ({ ...r, at: iso(r.ts) })),
          errors: t.errors.map((e) => ({ ...e, at: iso(e.ts) })),
          logs: t.logs.map((l) => ({ ...l, at: iso(l.ts) })),
        };
      },
    },
    {
      name: 'find_users',
      title: 'Find users',
      description:
        'People by your own user id (exact or partial) or anonymous id. Returns visitor ids for get_user and ' +
        'search_sessions.',
      input: z.object({
        projectId,
        query: z.string().min(1).max(256),
        limit: z.number().int().min(1).max(50).default(20),
      }),
      projectArg: 'projectId',
      run: (a) =>
        reads
          .findUsers(a.projectId as string, a.query as string, a.limit as number)
          .map((u) => ({ ...u, firstSeen: iso(u.firstSeen), lastSeen: iso(u.lastSeen) })),
    },
    {
      name: 'get_user',
      title: 'User details',
      description: 'One person: traits, totals, top routes and their 20 most recent sessions.',
      input: z.object({ visitorId: z.string().min(1).max(64) }),
      run: (a) => {
        const id = a.visitorId as string;
        const p = reads.projectOfVisitor(id);
        if (!p) throw new AppException(404, 'not_found', 'User not found');
        scope.project(p);
        const user = reads.user(id);
        const recent = reads.userSessions(id, { limit: 20 });
        return {
          ...user,
          url: reads.link(`/users/${id}`),
          recentSessions: recent.items.map((s) => ({
            ...s,
            startedAt: iso(s.startedAt),
            url: reads.link(`/sessions/${encodeURIComponent(s.id)}`),
          })),
        };
      },
    },
    {
      name: 'get_routes_report',
      title: 'Routes report',
      description:
        'Per route: views, time on page, exits, errors, rage and dead clicks; entry and exit pages; the most ' +
        'common page-to-page flows.',
      input: z.object({
        projectId,
        since,
        until,
        limit: z.number().int().min(1).max(100).default(30),
      }),
      projectArg: 'projectId',
      run: (a) =>
        reads.routes({ projectId: a.projectId as string, ...rangeOf(a), limit: a.limit as number }),
    },
    {
      name: 'get_heatmap_summary',
      title: 'Heatmap summary',
      description:
        'Where people click or move on a route (top 20 grid cells, x in percent of page width, y in px from ' +
        'the top), or how far they scroll (share reaching each 10 percent).',
      input: z.object({
        projectId,
        route: z
          .string()
          .min(1)
          .max(512)
          .describe('Route as listed by get_routes_report, e.g. /products/:id'),
        viewport: z.enum(VIEWPORT_CLASSES).default('desktop'),
        kind: z.enum(['click', 'move', 'scroll']).default('click'),
        since,
        until,
      }),
      projectArg: 'projectId',
      run: (a) => {
        const h = reads.heatmap({
          projectId: a.projectId as string,
          route: a.route as string,
          viewport: a.viewport as (typeof VIEWPORT_CLASSES)[number],
          kind: a.kind as 'click' | 'move' | 'scroll',
          ...rangeOf(a),
        });
        const step = 100 / HEATMAP_COLUMNS;
        return {
          route: h.route,
          viewport: h.viewport,
          kind: h.kind,
          pageViews: h.pages,
          topCells: [...h.cells]
            .sort((x, y) => y.count - x.count)
            .slice(0, 20)
            .map((c) => ({
              xPct: [c.x * step, (c.x + 1) * step],
              yPx: [c.y * HEATMAP_ROW_PX, (c.y + 1) * HEATMAP_ROW_PX],
              count: c.count,
            })),
          scroll: h.scroll,
          url: reads.link(`/heatmaps`),
        };
      },
    },
  ];
}

/** Turns a tool's JSON into an MCP result; very large results are cut with a note. */
export function toResult(value: Json) {
  let text = JSON.stringify(value);
  let truncated = false;
  if (text.length > MAX_TEXT) {
    text = `${text.slice(0, MAX_TEXT)}…`;
    truncated = true;
  }
  return {
    content: [
      {
        type: 'text' as const,
        text: truncated ? `${text}\n(result cut at 100 kB: use a smaller limit or a cursor)` : text,
      },
    ],
  };
}

/** Registers every tool on a fresh server. `call` wraps each run with access checks and the audit log. */
export function buildServer(
  tools: ToolDef[],
  call: (
    def: ToolDef,
    args: Record<string, unknown>,
  ) => ReturnType<typeof toResult> & { isError?: boolean },
): McpServer {
  const server = new McpServer(
    { name: 'replay', version: '0.1.0' },
    {
      instructions:
        'Read-only access to session replay, error tracking and behaviour analytics. Call list_projects ' +
        'first. Times are UTC ISO 8601. Links point at the dashboard, where a person can watch the recording. ' +
        'To learn what a user saw, use get_session_story, then get_page_text_at for one moment.',
    },
  );
  for (const def of tools) {
    server.registerTool(
      def.name,
      {
        title: def.title,
        description: def.description,
        inputSchema: def.input,
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      async (args: unknown) => call(def, (args ?? {}) as Record<string, unknown>),
    );
  }
  return server;
}
