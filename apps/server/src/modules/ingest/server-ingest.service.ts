import { normalizeRoute, scrubText, type Project, type ServerBatch } from '@app/shared';
import { LoggerProvider } from '../../common/logger.ts';
import { defineProvider } from '../../core/index.ts';
import { AlertsService } from '../alerts/alerts.service.ts';
import { ErrorsService, type ErrorEventInput } from '../errors/errors.service.ts';
import { logAttrs, logLevel, logMessage } from './log-text.ts';
import { IngestRepo, type LogRow, type ServerRequestRow } from './ingest.repo.ts';
import { IngestSignals } from './ingest.signals.ts';

/** Same rule as browser ingest: a month-old event is not live data. */
const MAX_EVENT_AGE_MS = 31 * 24 * 3600_000;

/**
 * Backend events from `@app/node`. They carry no session: the session timeline finds them through the
 * trace id the browser SDK put on the request (linked on read, because they often arrive first).
 */
export const ServerIngestService = defineProvider('ServerIngestService', (inject) => {
  const repo = inject(IngestRepo);
  const errors = inject(ErrorsService);
  const alerts = inject(AlertsService);
  const logger = inject(LoggerProvider);
  const signals = inject(IngestSignals);
  return {
    /** Returns how many request and log rows were new (errors are counted by their issues). */
    record(project: Project, batch: ServerBatch, now = Date.now()): { stored: number } {
      const skew = now - batch.sent_at;
      const reqs: ServerRequestRow[] = [];
      const logRows: LogRow[] = [];
      const failures: ErrorEventInput[] = [];

      for (const e of batch.events) {
        const ts = Math.min(e.ts + skew, now);
        if (ts < now - MAX_EVENT_AGE_MS) continue;
        const traceId = e.trace_id ?? null;
        const route = e.route ? normalizeRoute(e.route) : null;
        if (e.type === 'request') {
          reqs.push({
            id: e.id,
            ts,
            traceId,
            requestId: e.request_id ?? null,
            method: e.method.toUpperCase(),
            route: route ?? '/',
            status: e.status,
            durationMs: Math.round(e.duration_ms),
          });
        } else if (e.type === 'log') {
          logRows.push({
            id: e.id,
            ts,
            traceId,
            sessionId: null,
            source: 'server',
            level: logLevel(e.level),
            message: logMessage(e.message),
            attrs: logAttrs(e.attrs),
            route,
          });
        } else {
          failures.push({
            eventId: e.id,
            ts,
            route,
            sessionId: null,
            visitorId: null,
            traceId,
            source: 'server',
            props: {
              name: e.name,
              message: scrubText(e.message),
              stack: e.stack,
              request_id: e.request_id,
            },
          });
        }
      }

      const fresh = repo.writeServer(project.id, reqs, logRows);
      // Like browser ingest: a failure in issue filing, alerting or telemetry must not fail the batch.
      try {
        signals.serverBatch(project.id, fresh);
        errors.record(project, failures);
        if (reqs.length > 0) alerts.evaluateFailingRequests(project);
      } catch (err) {
        logger.error({ err }, 'could not process a server batch');
      }
      return { stored: fresh.requests.length + fresh.logs.length };
    },
  };
});
