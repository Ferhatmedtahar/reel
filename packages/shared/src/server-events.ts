import { z } from 'zod';

/**
 * The wire format of `POST /v1/server`, used by `@app/node` from customer backends (Node, edge, Lambda,
 * Workers). Authenticated with the project's secret key, so it has its own endpoint and schema.
 */
export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export const SERVER_MAX_EVENTS = 200;
export const SERVER_MAX_BODY_BYTES = 256 * 1024;
export const LOG_MAX_MESSAGE = 1024;
export const LOG_MAX_ATTRS_BYTES = 4096;

const id = z.string().min(8).max(64);
const traceId = z
  .string()
  .regex(/^[0-9a-f]{32}$/)
  .optional();

const base = {
  id,
  ts: z.number().int().positive(),
  trace_id: traceId,
  request_id: z.string().max(64).optional(),
  route: z.string().max(512).optional(),
};

export const serverEventSchema = z.discriminatedUnion('type', [
  z.object({
    ...base,
    type: z.literal('error'),
    name: z.string().max(100).default('Error'),
    message: z.string().max(2000),
    stack: z.string().max(8000).optional(),
  }),
  z.object({
    ...base,
    type: z.literal('request'),
    method: z.string().max(12),
    status: z.number().int().min(0).max(999),
    duration_ms: z.number().min(0).max(3_600_000),
  }),
  z.object({
    ...base,
    type: z.literal('log'),
    level: z.enum(LOG_LEVELS),
    message: z.string().max(8000),
    attrs: z.record(z.string().max(64), z.unknown()).default({}),
  }),
]);
export type ServerEvent = z.infer<typeof serverEventSchema>;

export const serverBatchSchema = z.object({
  batch_id: id,
  sent_at: z.number().int().positive(),
  sdk: z.object({ name: z.string().max(32), version: z.string().max(32) }),
  environment: z.string().max(64).optional(),
  release: z.string().max(64).optional(),
  events: z.array(serverEventSchema).min(1).max(SERVER_MAX_EVENTS),
});
export type ServerBatch = z.infer<typeof serverBatchSchema>;
