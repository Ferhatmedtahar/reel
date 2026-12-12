import {
  cleanBody,
  cleanHeaders,
  normalizeRoute,
  sanitizeUrl,
  SUMMARY_MAX_PROPS_BYTES,
  type EventBatch,
  type Project,
} from '@app/shared';
import { LoggerProvider } from '../../common/logger.ts';
import { defineProvider } from '../../core/index.ts';
import { AlertsService } from '../alerts/alerts.service.ts';
import { ProjectsService } from '../projects/projects.service.ts';
import { SettingsService } from '../settings/settings.service.ts';
import { ErrorsService } from '../errors/errors.service.ts';
import { IngestRepo, type StoredEvent } from './ingest.repo.ts';
import { IngestSignals } from './ingest.signals.ts';
import { isBot, parseUserAgent } from './user-agent.ts';

const MAX_PROPS_BYTES = 8 * 1024;
/** A request may carry the headers and bodies its project chose to capture. */
const REQUEST_MAX_PROPS_BYTES = 32 * 1024;
const MAX_TRAITS_BYTES = 4 * 1024;
const MAX_TRAIT_KEYS = 50;
/** Events older than this are dropped: a phone that was offline for a month is not live data. */
const MAX_EVENT_AGE_MS = 31 * 24 * 3600_000;

export interface IngestMeta {
  userAgent?: string;
  /** Injected so tests control the clock. */
  now?: number;
}

export interface IngestResult {
  /** False when the batch was a bot and was silently dropped. */
  accepted: boolean;
  stored: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function limitedProps(type: string, props: Record<string, unknown>): Record<string, unknown> {
  const max =
    type === 'interaction_summary'
      ? SUMMARY_MAX_PROPS_BYTES
      : type === 'request'
        ? REQUEST_MAX_PROPS_BYTES
        : MAX_PROPS_BYTES;
  return JSON.stringify(props).length > max ? { _truncated: true } : props;
}

function limitedTraits(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) return {};
  const entries = Object.entries(value).slice(0, MAX_TRAIT_KEYS);
  const traits = Object.fromEntries(entries);
  return JSON.stringify(traits).length > MAX_TRAITS_BYTES ? {} : traits;
}

const asRecord = (v: unknown): Record<string, string> =>
  isRecord(v) ? Object.fromEntries(Object.entries(v).map(([k, val]) => [k, String(val)])) : {};

/**
 * Applies the project's network settings to a `request` event. What the project did not switch on is
 * dropped, whatever the browser sent, and what is kept is cleaned again: a hostile or old client cannot
 * bring in a header or body the project refused or a credential the SDK should have removed.
 */
function networkDetail(
  props: Record<string, unknown>,
  net: { headers: boolean; requestBody: boolean; responseBody: boolean },
): Record<string, unknown> {
  const { req_headers, res_headers, req_body, res_body, ...rest } = props;
  const out: Record<string, unknown> = rest;
  if (net.headers && isRecord(req_headers)) out.req_headers = cleanHeaders(asRecord(req_headers));
  if (net.headers && isRecord(res_headers)) out.res_headers = cleanHeaders(asRecord(res_headers));
  if (net.requestBody && typeof req_body === 'string') out.req_body = cleanBody(req_body);
  if (net.responseBody && typeof res_body === 'string') out.res_body = cleanBody(res_body);
  return out;
}

export const IngestService = defineProvider('IngestService', (inject) => {
  const repo = inject(IngestRepo);
  const settings = inject(SettingsService);
  const errors = inject(ErrorsService);
  const alerts = inject(AlertsService);
  const logger = inject(LoggerProvider);
  const signals = inject(IngestSignals);
  const projects = inject(ProjectsService);
  return {
    record(project: Project, batch: EventBatch, meta: IngestMeta = {}): IngestResult {
      const sessionId = `${project.id}:${batch.session_id}`;
      if (!settings.bool('ingestAllowBots') && isBot(meta.userAgent)) {
        signals.browserBatch(project.id, sessionId, 'bot');
        return { accepted: false, stored: 0 };
      }

      const now = meta.now ?? Date.now();
      // Clock skew: shift every timestamp by how far the client clock is from ours (brief section 6).
      const skew = now - batch.sent_at;

      const net = projects.recording(project.id).network;
      const stored: StoredEvent[] = batch.events
        .map((e) => {
          const url = sanitizeUrl(e.url);
          return {
            id: e.id,
            type: e.type,
            ts: Math.min(e.ts + skew, now),
            url,
            route: e.route ?? normalizeRoute(url),
            props: limitedProps(
              e.type,
              e.type === 'request' ? networkDetail(e.props, net) : e.props,
            ),
          };
        })
        .filter((e) => e.ts >= now - MAX_EVENT_AGE_MS)
        .sort((a, b) => a.ts - b.ts);
      if (stored.length === 0) {
        signals.browserBatch(project.id, sessionId, 'empty');
        return { accepted: true, stored: 0 };
      }

      let userId = batch.user_id;
      let traits: Record<string, unknown> = {};
      for (const e of batch.events) {
        if (e.type !== 'identify') continue;
        if (typeof e.props.userId === 'string' && e.props.userId) userId = e.props.userId;
        traits = { ...traits, ...limitedTraits(e.props.traits) };
      }

      const result = repo.write({
        projectId: project.id,
        anonId: batch.anon_id,
        userId,
        traits,
        sessionId,
        ua: parseUserAgent(meta.userAgent),
        viewport: batch.viewport,
        events: stored,
      });

      // Downstream work only sees events that were really new, and a failure there must not fail ingest.
      try {
        signals.browserBatch(
          project.id,
          sessionId,
          'stored',
          result.inserted,
          result.newSession,
          userId,
        );
        const failures = result.inserted.filter((e) => e.type === 'error');
        errors.record(
          project,
          failures.map((e) => ({
            eventId: e.id,
            ts: e.ts,
            route: e.route,
            sessionId,
            visitorId: result.visitorId,
            userId,
            props: e.props,
          })),
        );
        if (result.inserted.some((e) => e.type === 'request')) alerts.requestsArrived(project);
      } catch (e) {
        logger.error({ err: e }, 'could not process errors for a batch');
      }
      return { accepted: true, stored: result.inserted.length };
    },
  };
});
