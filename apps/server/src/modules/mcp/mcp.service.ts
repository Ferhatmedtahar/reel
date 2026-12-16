import type { AuditResult } from '@app/shared';
import { createMcpHandler } from '@modelcontextprotocol/server';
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

  const scopeFor = (who: Principal) => {
    const allowed = new Set(who.projectIds);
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
    who: Principal,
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

  const handler = createMcpHandler(
    ({ authInfo }) => {
      const who = authInfo ? callers.get(authInfo.token)?.who : undefined;
      // The controller only calls us with a verified token; no caller here would be a wiring bug.
      if (!who) throw new Error('MCP request without a verified caller');
      const scope = scopeFor(who);
      const tools = defineTools(reads, scope);
      return buildServer(tools, (def, args) => {
        const started = Date.now();
        scope.touched = null;
        const named = def.projectArg ? args[def.projectArg] : undefined;
        try {
          if (typeof named === 'string') scope.project(named);
          const value = def.run(args);
          audit(who, def, scope.touched, args, 'ok', started);
          return toResult(value);
        } catch (e) {
          if (e instanceof AccessDenied) {
            audit(who, def, scope.touched, args, 'denied', started);
            return {
              isError: true,
              content: [
                { type: 'text' as const, text: 'This token has no access to that project.' },
              ],
            };
          }
          audit(who, def, scope.touched, args, 'error', started);
          if (e instanceof AppException) {
            return { isError: true, content: [{ type: 'text' as const, text: e.message }] };
          }
          logger.error({ err: e, tool: def.name }, 'MCP tool failed');
          return { isError: true, content: [{ type: 'text' as const, text: 'Internal error' }] };
        }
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
  };
});
