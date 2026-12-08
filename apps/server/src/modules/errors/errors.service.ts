import type {
  Issue,
  IssueDetail,
  IssueListQuery,
  Occurrence,
  Page,
  PageQuery,
  Project,
  UpdateIssueBody,
} from '@app/shared';
import { MetricsProvider } from '../../common/metrics.ts';
import { OtlpExporter } from '../../common/otlp.ts';
import { defineProvider, NotFoundException } from '../../core/index.ts';
import { AlertsService } from '../alerts/alerts.service.ts';
import { ProjectsService } from '../projects/projects.service.ts';
import { ErrorsRepo, type IssueRow } from './errors.repo.ts';
import { fingerprint } from './fingerprint.ts';

const toIssue = (r: IssueRow): Issue => ({
  id: r.id,
  projectId: r.projectId,
  title: r.title,
  status: r.status,
  firstSeen: r.firstSeen,
  lastSeen: r.lastSeen,
  count: r.count,
  usersAffected: r.usersAffected,
});

const text = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.slice(0, max) : null;

/** One stored `error` event, with where it happened. */
export interface ErrorEventInput {
  eventId: string;
  ts: number;
  route: string | null;
  /** Null for a backend error: it is linked to a session on read, through `traceId`. */
  sessionId: string | null;
  visitorId: string | null;
  props: Record<string, unknown>;
  traceId?: string | null;
  /** The app's own user id, when the visitor was identified. Exported only with OTLP_INCLUDE_USER_ID. */
  userId?: string | null;
  /** Default `browser`. Backend errors group separately, so the same message in both is two issues. */
  source?: 'browser' | 'server';
}

export const ErrorsService = defineProvider('ErrorsService', (inject) => {
  const repo = inject(ErrorsRepo);
  const alerts = inject(AlertsService);
  const projects = inject(ProjectsService);
  const metrics = inject(MetricsProvider);
  const otlp = inject(OtlpExporter);

  const get = (id: string): IssueRow => {
    const row = repo.findById(id);
    if (!row) throw new NotFoundException('Issue not found');
    return row;
  };

  return {
    /** Files new error events under issues and raises alerts. Never throws into ingest. */
    record(project: Pick<Project, 'id' | 'name'>, errorEvents: ErrorEventInput[]): void {
      for (const e of errorEvents) {
        const name = text(e.props.name, 100) ?? 'Error';
        const message = text(e.props.message, 1000) ?? '(no message)';
        const stack = text(e.props.stack, 4000);
        const source = e.source ?? 'browser';
        const result = repo.record({
          eventId: e.eventId,
          projectId: project.id,
          fingerprint: fingerprint(source === 'server' ? `server:${name}` : name, message, stack),
          title: `${name}: ${message}`.slice(0, 200),
          sessionId: e.sessionId,
          visitorId: e.visitorId,
          ts: e.ts,
          route: e.route,
          message,
          stack,
          requestId: text(e.props.request_id, 64),
          traceId: e.traceId ?? null,
          source,
        });
        if (!result) continue;
        const issue = toIssue(result.issue);
        metrics.errors.inc({ project: project.id, source });
        otlp.log({
          ts: e.ts,
          severity: 'error',
          body: issue.title,
          traceId: e.traceId,
          attrs: {
            'app.kind': 'error',
            'app.project_id': project.id,
            'app.source': source,
            'app.issue_id': issue.id,
            'app.session_id': e.sessionId,
            'enduser.id': otlp.includeUserId ? (e.userId ?? null) : null,
            'exception.type': name,
            'exception.message': message,
            'http.route': e.route,
          },
        });
        const subject = {
          project: { id: project.id, name: project.name },
          issue,
          route: e.route,
          session: e.sessionId ? { id: e.sessionId, ts: e.ts } : undefined,
        };
        if (result.isNew) alerts.notifyIssue('new_issue', subject);
        else if (result.regression) alerts.notifyIssue('regression', subject);
        alerts.evaluateSpike(subject, (minutes) =>
          repo.countSince(result.issue.id, Date.now() - minutes * 60_000),
        );
      }
    },

    list(q: IssueListQuery): Page<Issue> {
      projects.get(q.projectId);
      const page = repo.page(q.projectId, q.status, q.from, q.to, q.cursor, q.limit);
      return { items: page.items.map(toIssue), nextCursor: page.nextCursor };
    },

    get(id: string): IssueDetail {
      const row = get(id);
      const latest = repo.occurrences(id, undefined, 1).items[0] ?? null;
      return { ...toIssue(row), latest, alerts: alerts.forIssue(id) };
    },

    setStatus(id: string, body: UpdateIssueBody): Issue {
      get(id);
      repo.setStatus(id, body.status);
      return toIssue(get(id));
    },

    occurrences(id: string, q: PageQuery): Page<Occurrence> {
      get(id);
      return repo.occurrences(id, q.cursor, q.limit);
    },
  };
});
