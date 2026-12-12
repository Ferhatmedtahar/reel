import { z } from 'zod';
import { pageQuerySchema } from './pagination.ts';

/** One replay chunk is at most 5 MB on the wire; gzip may inflate it to at most 20 MB. */
export const REPLAY_MAX_BODY_BYTES = 5 * 1024 * 1024;
export const REPLAY_MAX_INFLATED_BYTES = 20 * 1024 * 1024;
export const REPLAY_MAX_EVENTS_PER_CHUNK = 5000;
/** Seek this far before an error so the viewer sees what led up to it (brief section 15). */
export const REPLAY_LEAD_IN_MS = 2000;

/**
 * What the SDK posts to `/v1/r`. The rrweb events are opaque here: only their count and time range
 * matter to the server, and the dashboard's player reads them.
 */
export const replayChunkSchema = z.object({
  batch_id: z.string().min(1).max(64),
  session_id: z.string().min(1).max(64),
  anon_id: z.string().min(1).max(64),
  user_id: z.string().max(256).nullish(),
  /** Client clock at send time, for the same skew correction as events. */
  sent_at: z.number().int().positive(),
  /** 0, 1, 2 ... within a session. (session, seq) is the idempotency key. */
  seq: z.number().int().min(0).max(100_000),
  events: z
    .array(z.object({ timestamp: z.number().positive(), type: z.number().int() }).loose())
    .min(1)
    .max(REPLAY_MAX_EVENTS_PER_CHUNK),
});
export type ReplayChunkBody = z.infer<typeof replayChunkSchema>;

/**
 * Where to seek so the player shows what happened just before `eventTs`.
 * `replayFirstTs` is the server-clock time of the first recorded event.
 */
export function replayOffsetFor(
  eventTs: number,
  replayFirstTs: number | null,
  leadInMs: number = REPLAY_LEAD_IN_MS,
): number {
  if (replayFirstTs === null) return 0;
  return Math.max(0, Math.round(eventTs - replayFirstTs - leadInMs));
}

/** Patterns worth a look, computed per session as events arrive (brief section 10). */
export const SESSION_FLAGS = [
  'rage_clicks',
  'dead_clicks',
  'error_then_leave',
  'u_turn',
  'form_abandon',
  'long_idle_then_click',
] as const;
export type SessionFlag = (typeof SESSION_FLAGS)[number];

export const sessionListQuerySchema = z
  .object({
    projectId: z.string().min(1).max(64),
    from: z.coerce.number().int().nonnegative(),
    to: z.coerce.number().int().positive(),
    /** Only sessions that have a recording. */
    hasReplay: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    hasErrors: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    visitorId: z.string().min(1).max(64).optional(),
    flag: z.enum(SESSION_FLAGS).optional(),
  })
  .extend(pageQuerySchema.shape)
  .refine((v) => v.to > v.from, { message: 'Range must be positive', path: ['to'] });
export type SessionListQuery = z.infer<typeof sessionListQuerySchema>;

export interface SessionListItem {
  id: string;
  startedAt: number;
  durationMs: number;
  entryRoute: string | null;
  pageviews: number;
  errors: number;
  rageClicks: number;
  userId: string | null;
  anonId: string;
  device: string | null;
  browser: string | null;
  hasReplay: boolean;
  flags: string[];
}

export interface SessionBehavior {
  scrollMaxPct: number;
  moveDistancePx: number;
  moveDirectionChanges: number;
  idleMs: number;
  /** Fastest first click across the session's pages, or null if the visitor never clicked. */
  timeToFirstClickMs: number | null;
  hoverDwell: { selector: string; ms: number }[];
}

export interface SessionDetail extends SessionListItem {
  projectId: string;
  endedAt: number | null;
  exitRoute: string | null;
  clicks: number;
  deadClicks: number;
  os: string | null;
  viewportW: number | null;
  viewportH: number | null;
  /** Server-clock time of the first recorded event, or null when nothing was recorded. */
  replayFirstTs: number | null;
  replayBytes: number;
  behavior: SessionBehavior;
}

export type TimelineKind =
  | 'pageview'
  | 'error'
  | 'request'
  | 'rage_click'
  | 'dead_click'
  | 'custom'
  | 'log'
  | 'server_request'
  | 'server_error';

export interface TimelineItem {
  id: string;
  kind: TimelineKind;
  ts: number;
  label: string;
  /** For `error`, the issue id, so the viewer can open the issue. */
  issueId: string | null;
  /** For a browser `request` the project captured details of: headers and bodies, already cleaned. */
  detail?: {
    reqHeaders?: Record<string, string>;
    resHeaders?: Record<string, string>;
    reqBody?: string;
    resBody?: string;
  };
}

export interface ReplayChunkInfo {
  seq: number;
  /** Server-clock times (client times shifted by the batch's clock skew). */
  firstTs: number;
  lastTs: number;
  eventCount: number;
  hasSnapshot: boolean;
  bytes: number;
}

export interface ReplayManifest {
  sessionId: string;
  /** False once retention removed the recording: show "expired" instead of an empty player. */
  available: boolean;
  firstTs: number | null;
  chunks: ReplayChunkInfo[];
}
