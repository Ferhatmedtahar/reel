import { z } from 'zod';

/** The ingest wire format (snake_case on purpose, see brief section 6). */
export const EVENT_TYPES = [
  'pageview',
  'click',
  'rage_click',
  'dead_click',
  'error',
  'request',
  'identify',
  'custom',
  'interaction_summary',
  'log',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

const id = z.string().min(8).max(64);

export const eventSchema = z.object({
  id,
  type: z.enum(EVENT_TYPES),
  ts: z.number().int().positive(),
  url: z.string().max(2048),
  route: z.string().max(512).optional(),
  props: z.record(z.string().max(64), z.unknown()).default({}),
});
export type IngestEvent = z.infer<typeof eventSchema>;

export const MAX_EVENTS_PER_BATCH = 500;

export const eventBatchSchema = z.object({
  batch_id: id,
  sent_at: z.number().int().positive(),
  sdk: z.object({ name: z.string().max(32), version: z.string().max(32) }),
  session_id: id,
  anon_id: id,
  user_id: z.string().min(1).max(256).nullable().default(null),
  viewport: z
    .object({ w: z.number().int().min(0).max(20000), h: z.number().int().min(0).max(20000) })
    .optional(),
  events: z.array(eventSchema).min(1).max(MAX_EVENTS_PER_BATCH),
});
export type EventBatch = z.infer<typeof eventBatchSchema>;

export const INGEST_MAX_BODY_BYTES = 512 * 1024;
/** Zip-bomb guard: a gzip body may inflate to at most 4x the raw cap (brief section 6). */
export const INGEST_MAX_INFLATED_BYTES = INGEST_MAX_BODY_BYTES * 4;
export const PROJECT_KEY_HEADER = 'x-project-key';
