import { normalizeRoute, type LogLevel } from '@app/shared';
import { MetricsProvider } from '../../common/metrics.ts';
import { OtlpExporter } from '../../common/otlp.ts';
import { defineProvider } from '../../core/index.ts';
import type { LogRow, ServerRequestRow, StoredEvent } from './ingest.repo.ts';
import { logLevel, logMessage } from './log-text.ts';

/** A request counts as failed when it answered 4xx/5xx or got no answer at all (status 0). */
export const isFailedStatus = (status: number) => status === 0 || status >= 400;

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown) => (typeof v === 'string' ? v : '');

/**
 * Turns freshly stored rows into metrics and OTLP log records. Only new rows come here, so a retried batch
 * counts nothing twice. Labels hold the project id, never a user or session id.
 */
export const IngestSignals = defineProvider('IngestSignals', (inject) => {
  const metrics = inject(MetricsProvider);
  const otlp = inject(OtlpExporter);

  const failedRequest = (
    project: string,
    source: 'browser' | 'server',
    r: { ts: number; method: string; route: string; status: number; durationMs: number },
    extra: { traceId?: string | null; sessionId?: string | null; userId?: string | null },
  ) => {
    metrics.failedRequests.inc({ project, source });
    otlp.log({
      ts: r.ts,
      severity: r.status >= 500 || r.status === 0 ? 'error' : 'warn',
      body: `${r.method} ${r.route} ${r.status === 0 ? 'no response' : r.status}`,
      traceId: extra.traceId,
      attrs: {
        'app.kind': 'failed_request',
        'app.project_id': project,
        'app.source': source,
        'app.session_id': extra.sessionId,
        'enduser.id': otlp.includeUserId ? (extra.userId ?? null) : null,
        'http.request.method': r.method,
        'http.route': r.route,
        'http.response.status_code': r.status,
        'app.duration_ms': r.durationMs,
      },
    });
  };

  const log = (
    project: string,
    source: 'browser' | 'server',
    l: { ts: number; level: LogLevel; message: string; route: string | null },
    extra: { traceId?: string | null; sessionId?: string | null; userId?: string | null },
  ) => {
    metrics.logs.inc({ project, source, level: l.level });
    otlp.log({
      ts: l.ts,
      severity: l.level,
      body: l.message,
      traceId: extra.traceId,
      attrs: {
        'app.kind': 'log',
        'app.project_id': project,
        'app.source': source,
        'app.session_id': extra.sessionId,
        'enduser.id': otlp.includeUserId ? (extra.userId ?? null) : null,
        'http.route': l.route,
      },
    });
  };

  return {
    browserBatch(
      project: string,
      sessionId: string,
      result: 'stored' | 'empty' | 'bot',
      inserted: StoredEvent[] = [],
      newSession = false,
      userId: string | null = null,
    ): void {
      // A retry of a batch we already have stores nothing: it is counted apart so the rate stays honest.
      const outcome = result === 'stored' && inserted.length === 0 ? 'duplicate' : result;
      metrics.ingestBatches.inc({ endpoint: 'browser', result: outcome });
      if (newSession) metrics.sessions.inc({ project });
      for (const e of inserted) {
        metrics.ingestEvents.inc({ project, type: e.type });
        if (e.type === 'pageview') metrics.pageviews.inc({ project });
        else if (e.type === 'rage_click') metrics.frustration.inc({ project, kind: 'rage' });
        else if (e.type === 'dead_click') metrics.frustration.inc({ project, kind: 'dead' });
        else if (e.type === 'request') {
          const status = num(e.props.status);
          if (!isFailedStatus(status)) continue;
          failedRequest(
            project,
            'browser',
            {
              ts: e.ts,
              method: (str(e.props.method) || 'GET').toUpperCase().slice(0, 12),
              // Same route the stored row gets: the called URL, not the page it was called from.
              route: normalizeRoute(str(e.props.target).slice(0, 2048) || e.url),
              status,
              durationMs: Math.round(num(e.props.duration_ms)),
            },
            { sessionId, userId, traceId: str(e.props.trace_id) || null },
          );
        } else if (e.type === 'log') {
          const message = logMessage(str(e.props.message));
          const level = logLevel(e.props.level);
          log(
            project,
            'browser',
            { ts: e.ts, level, message, route: e.route },
            { sessionId, userId },
          );
        }
      }
    },

    serverBatch(project: string, fresh: { requests: ServerRequestRow[]; logs: LogRow[] }): void {
      metrics.ingestBatches.inc({ endpoint: 'server', result: 'stored' });
      metrics.ingestEvents.inc({ project, type: 'server_request' }, fresh.requests.length);
      metrics.ingestEvents.inc({ project, type: 'server_log' }, fresh.logs.length);
      for (const r of fresh.requests) {
        if (isFailedStatus(r.status)) failedRequest(project, 'server', r, { traceId: r.traceId });
      }
      for (const l of fresh.logs) log(project, 'server', l, { traceId: l.traceId });
    },
  };
});
