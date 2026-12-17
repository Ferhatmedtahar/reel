import type { AuditResult } from '@app/shared';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { MetricsProvider } from '../../common/metrics.ts';
import { LoggerProvider } from '../../common/logger.ts';
import { AppException, defineProvider, type Inject } from '../../core/index.ts';
import { AnalyticsService } from '../analytics/analytics.service.ts';
import { ErrorsService } from '../errors/errors.service.ts';
import { HeatmapsService } from '../heatmaps/heatmaps.service.ts';
import { OAuthService, type Principal } from '../oauth/oauth.service.ts';
import { ProjectsService } from '../projects/projects.service.ts';
import { ReplayService } from '../replay/replay.service.ts';
import { SessionsService } from '../sessions/sessions.service.ts';
import { UsersService } from '../users/users.service.ts';
import { McpRepo } from './mcp.repo.ts';
import {
  AccessDenied,
  buildServer,
  defineTools,
  toResult,
  type ToolDef,
  type ToolScope,
} from './mcp.tools.ts';

const MAX_AUDIT_ARGS = 1000;

/** Every read a tool may make, bound to the services that own the data. */
function makeReads(inject: Inject) {
  const repo = inject(McpRepo);
  const projects = inject(ProjectsService);
  const sessions = inject(SessionsService);
  const errors = inject(ErrorsService);
  const analytics = inject(AnalyticsService);
  const heatmaps = inject(HeatmapsService);
  const users = inject(UsersService);
  const replay = inject(ReplayService);
  const base = inject(OAuthService).issuer;
  return {
    link: (path: string) => `${base}${path}`,
    projects: () => projects.all().map((p) => ({ id: p.id, name: p.name })),
    overview: (q: Parameters<typeof analytics.overview>[0]) => analytics.overview(q),
    routes: (q: Parameters<typeof analytics.routes>[0]) => analytics.routes(q),
    heatmap: (q: Parameters<typeof heatmaps.get>[0]) => heatmaps.get(q),
    sessions: (q: Parameters<typeof sessions.list>[0]) => sessions.list(q),
    session: (id: string) => sessions.get(id),
    timeline: (id: string) => sessions.timeline(id).items,
    story: (id: string) => replay.story(id, sessions.timeline(id).items),
    pageTextAt: (id: string, ts: number) => replay.pageTextAt(id, ts),
    replayStart: (id: string) => replay.manifest(id).firstTs,
    projectOfSession: (id: string) => repo.projectOfSession(id),
    issues: (q: Parameters<typeof errors.list>[0]) => errors.list(q),
    issue: (id: string) => errors.get(id),
    occurrences: (id: string, q: { limit: number; cursor?: string }) => errors.occurrences(id, q),
    failedRequests: (...a: Parameters<typeof repo.failedRequests>) => repo.failedRequests(...a),
    logs: (...a: Parameters<typeof repo.logs>) => repo.logs(...a),
    trace: (projectId: string, traceId: string) => repo.trace(projectId, traceId),
    findUsers: (projectId: string, q: string, limit: number) => repo.findUsers(projectId, q, limit),
    projectOfVisitor: (id: string) => repo.projectOfVisitor(id),
    user: (id: string) => users.get(id),
    userSessions: (id: string, q: { limit: number }) => users.sessions(id, q),
  };
}
export type McpReads = ReturnType<typeof makeReads>;

/**
 * The MCP server. Stateless: one fresh McpServer per HTTP request, built for the caller's token, so a tool
 * can only ever see the projects that token was granted. Every tool call is written to the audit log.
 */
export const McpService = defineProvider('McpService', (inject) => {
  const reads = makeReads(inject);
  const oauth = inject(OAuthService);
  const logger = inject(LoggerProvider);
  const metrics = inject(MetricsProvider);
  /** The verified caller of each in-flight request, keyed by its token (counted: a client may overlap calls). */
  const callers = new Map<string, { who: Principal; n: number }>();

  const scopeFor = (projectIds: readonly string[]) => {
    const allowed = new Set(projectIds);
    const scope: ToolScope & { touched: string | null } = {
      touched: null,
      project(projectId: string) {
        scope.touched = projectId;
        if (!allowed.has(projectId)) throw new AccessDenied();
      },
      allowedProjects: () => [...allowed],
    };
    return scope;
  };

  const audit = (
    who: Caller,
    def: ToolDef,
    projectId: string | null,
    args: unknown,
    result: AuditResult,
    started: number,
  ) => {
    metrics.mcpCalls.inc({ tool: def.name, result });
    try {
      oauth.record({
        ts: started,
        tokenId: who.tokenId,
        adminId: who.adminId,
        actor: who.actor,
        tool: def.name,
        projectId,
        args: JSON.stringify(args ?? {}).slice(0, MAX_AUDIT_ARGS),
        result,
        durationMs: Date.now() - started,
      });
    } catch (err) {
      logger.error({ err, tool: def.name }, 'could not write the MCP audit log');
    }
  };

  /** One tool call: project check, run, audit. The only path a tool runs through, for `/mcp` and in process. */
  const runTool = (
    who: Caller,
    scope: ReturnType<typeof scopeFor>,
    def: ToolDef,
    args: Record<string, unknown>,
  ): { ok: true; value: object } | { ok: false; message: string } => {
    const started = Date.now();
    scope.touched = null;
    const named = def.projectArg ? args[def.projectArg] : undefined;
    try {
      if (typeof named === 'string') scope.project(named);
      const value = def.run(args);
      audit(who, def, scope.touched, args, 'ok', started);
      return { ok: true, value };
    } catch (e) {
      if (e instanceof AccessDenied) {
        audit(who, def, scope.touched, args, 'denied', started);
        return { ok: false, message: who.deniedMessage };
      }
      audit(who, def, scope.touched, args, 'error', started);
      if (e instanceof AppException) return { ok: false, message: e.message };
      logger.error({ err: e, tool: def.name }, 'MCP tool failed');
      return { ok: false, message: 'Internal error' };
    }
  };

  const handler = createMcpHandler(
    ({ authInfo }) => {
      const who = authInfo ? callers.get(authInfo.token)?.who : undefined;
      // The controller only calls us with a verified token; no caller here would be a wiring bug.
      if (!who) throw new Error('MCP request without a verified caller');
      const scope = scopeFor(who.projectIds);
      const tools = defineTools(reads, scope);
      const caller: Caller = { ...who, deniedMessage: 'This token has no access to that project.' };
      return buildServer(tools, (def, args) => {
        const out = runTool(caller, scope, def, args);
        if (out.ok) return toResult(out.value);
        return { isError: true, content: [{ type: 'text' as const, text: out.message }] };
      });
    },
    {
      responseMode: 'json',
      maxRequestBodySize: 256 * 1024,
      onerror: (err) => logger.warn({ err: err.message }, 'MCP request rejected'),
    },
  );

  return {
    /** Serves one `/mcp` request for an already verified caller. */
    async handle(req: Request, who: Principal, token: string): Promise<Response> {
      const entry = callers.get(token) ?? { who, n: 0 };
      entry.n += 1;
      callers.set(token, entry);
      try {
        return await handler.fetch(req, {
          authInfo: {
            token,
            clientId: who.clientId,
            scopes: who.scopes,
            expiresAt: Math.floor(who.expiresAt / 1000),
            resource: new URL(oauth.resource),
          },
        });
      } finally {
        entry.n -= 1;
        if (entry.n === 0) callers.delete(token);
      }
    },

    /**
     * The same tools for an in-process caller (the dashboard assistant), limited to `projectIds`. Arguments
     * are validated with each tool's schema here, since no MCP SDK sits in between. Calls are audited under
     * `actor` with no token. Results longer than `maxChars` are cut with a note.
     */
    local(
      who: { adminId: string; actor: string },
      projectIds: string[],
      maxChars: number,
    ): LocalTools {
      const scope = scopeFor(projectIds);
      const defs = defineTools(reads, scope);
      const byName = new Map(defs.map((d) => [d.name, d]));
      const caller: Caller = {
        tokenId: null,
        adminId: who.adminId,
        actor: who.actor,
        deniedMessage:
          "That project is outside this chat. Only the chat's own project can be read.",
      };
      return {
        declarations: defs.map((d) => ({
          name: d.name,
          description: `${d.title}. ${d.description}`,
          parameters: toolJsonSchema(d.input),
        })),
        call(name, rawArgs) {
          const def = byName.get(name);
          if (!def) return { ok: false, text: `Unknown tool: ${name}` };
          const parsed = def.input.safeParse(rawArgs ?? {});
          if (!parsed.success) {
            const issues = parsed.error.issues
              .slice(0, 5)
              .map((i) => `${i.path.join('.') || 'args'}: ${i.message}`);
            return { ok: false, text: `Invalid arguments. ${issues.join('; ')}` };
          }
          const out = runTool(caller, scope, def, parsed.data as Record<string, unknown>);
          if (!out.ok) return { ok: false, text: out.message };
          let text = JSON.stringify(out.value);
          if (text.length > maxChars) {
            text = `${text.slice(0, maxChars)}… (result cut: use a smaller limit, a narrower range or a cursor)`;
          }
          return { ok: true, text };
        },
      };
    },
  };
});

/** Who a tool call is audited as. `tokenId` is null for in-process callers. */
interface Caller {
  tokenId: string | null;
  adminId: string;
  actor: string;
  deniedMessage: string;
}

export interface LocalToolDeclaration {
  name: string;
  description: string;
  /** JSON Schema of the arguments (an object). */
  parameters: Record<string, unknown>;
}

export interface LocalTools {
  declarations: LocalToolDeclaration[];
  /** Never throws: a failure comes back as `ok: false` with a message safe to show the model. */
  call(name: string, args: unknown): { ok: boolean; text: string };
}

/** The tool's zod input as plain JSON Schema, without the keys model APIs reject. */
function toolJsonSchema(input: z.ZodType): Record<string, unknown> {
  const schema = z.toJSONSchema(input, { io: 'input', unrepresentable: 'any' }) as Record<
    string,
    unknown
  >;
  delete schema.$schema;
  return schema;
}
