import { gunzipSync } from 'node:zlib';
import {
  eventBatchSchema,
  INGEST_MAX_BODY_BYTES,
  INGEST_MAX_INFLATED_BYTES,
  SERVER_MAX_BODY_BYTES,
  serverBatchSchema,
  type EventBatch,
  type ServerBatch,
} from '@app/shared';
import type { z } from 'zod';
import {
  BadRequestException,
  PayloadTooLargeException,
  ValidationException,
} from '../../core/index.ts';

/** Reads at most `max` bytes. Stops reading as soon as the cap is crossed. */
async function readCapped(req: Request, max: number): Promise<Uint8Array> {
  const declared = Number(req.headers.get('content-length') ?? 0);
  if (declared > max) throw new PayloadTooLargeException();
  if (!req.body) return new Uint8Array();
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      throw new PayloadTooLargeException();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/**
 * The ingest pipe: size cap, optional gzip with an inflated-size cap (zip bombs), JSON, then zod.
 * Everything in the body is hostile until this returns.
 */
async function readIngestBody<S extends z.ZodType>(
  req: Request,
  schema: S,
  maxBytes: number,
): Promise<z.infer<S>> {
  let bytes = await readCapped(req, maxBytes);
  const encoding = (req.headers.get('content-encoding') ?? 'identity').toLowerCase();
  if (encoding === 'gzip') {
    try {
      bytes = gunzipSync(bytes, { maxOutputLength: INGEST_MAX_INFLATED_BYTES });
    } catch (e) {
      if ((e as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE') {
        throw new PayloadTooLargeException('Decompressed payload too large');
      }
      throw new BadRequestException('Body is not valid gzip');
    }
  } else if (encoding !== 'identity') {
    throw new BadRequestException(`Unsupported content-encoding "${encoding}"`);
  }

  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new BadRequestException('Request body must be valid JSON');
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success)
    throw new ValidationException({ where: 'body', issues: parsed.error.issues });
  return parsed.data;
}

/** A browser batch for `POST /v1/e`. */
export const readEventBatch = (req: Request): Promise<EventBatch> =>
  readIngestBody(req, eventBatchSchema, INGEST_MAX_BODY_BYTES);

/** A backend batch for `POST /v1/server`. */
export const readServerBatch = (req: Request): Promise<ServerBatch> =>
  readIngestBody(req, serverBatchSchema, SERVER_MAX_BODY_BYTES);
