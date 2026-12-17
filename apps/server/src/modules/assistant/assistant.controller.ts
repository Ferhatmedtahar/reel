import {
  ASSISTANT_MAX_BODY_BYTES,
  assistantChatParamsSchema,
  assistantPinBodySchema,
  assistantProjectQuerySchema,
  assistantSendBodySchema,
  pageQuerySchema,
  type AssistantStreamEvent,
} from '@app/shared';
import {
  BadRequestException,
  defineController,
  PayloadTooLargeException,
  ValidationException,
} from '../../core/index.ts';
import { AuthGuard, CsrfGuard, currentAdmin } from '../auth/auth.guard.ts';
import { AssistantRateGuard, AssistantReadyGuard } from './assistant.guard.ts';
import { AssistantRetentionJob } from './assistant.job.ts';
import { AssistantService } from './assistant.service.ts';

/** Reads at most `max` bytes of the body, then parses JSON. Stops reading as soon as the cap is crossed. */
async function readCappedJson(req: Request, max: number): Promise<unknown> {
  const declared = Number(req.headers.get('content-length') ?? 0);
  if (declared > max)
    throw new PayloadTooLargeException('The message and attachments are too large');
  if (!req.body) throw new BadRequestException('Request body must be valid JSON');
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      throw new PayloadTooLargeException('The message and attachments are too large');
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new BadRequestException('Request body must be valid JSON');
  }
}

const listQuerySchema = assistantProjectQuerySchema.extend(pageQuerySchema.shape);

/**
 * `/api/assistant`: the dashboard chat. Admin session and CSRF header on every route (there is one admin and
 * no roles, so being that admin is the whole check). Sending is also gated on the assistant being set up and
 * rate limited per admin, before the body is read.
 */
export const AssistantController = defineController(
  '/api/assistant',
  { guards: [AuthGuard, CsrfGuard] },
  ({ inject, route }) => {
    const assistant = inject(AssistantService);
    // Built here so its daily timer starts at boot.
    inject(AssistantRetentionJob);
    return [
      route.get('/status', () => assistant.status()),
      route.get('/suggestions', ({ query }) => assistant.suggestions(query.projectId), {
        schemas: { query: assistantProjectQuerySchema },
      }),
      route.get(
        '/chats',
        ({ query, http }) => assistant.chats(query.projectId, currentAdmin(http), query),
        { schemas: { query: listQuerySchema } },
      ),
      // Registered before `/chats/:id` so "pinned" is not read as a chat id.
      route.get(
        '/chats/pinned',
        ({ query, http }) => assistant.pinnedChats(query.projectId, currentAdmin(http)),
        { schemas: { query: assistantProjectQuerySchema } },
      ),
      route.patch(
        '/chats/:id',
        ({ params, body, http }) => assistant.setPinned(params.id, currentAdmin(http), body.pinned),
        { schemas: { params: assistantChatParamsSchema, body: assistantPinBodySchema } },
      ),
      route.get('/chats/:id', ({ params, http }) => assistant.chat(params.id, currentAdmin(http)), {
        schemas: { params: assistantChatParamsSchema },
      }),
      route.delete(
        '/chats/:id',
        ({ params, http }) => assistant.deleteChat(params.id, currentAdmin(http)),
        { schemas: { params: assistantChatParamsSchema } },
      ),
      route.post(
        '/messages',
        async ({ http }) => {
          const raw = await readCappedJson(http.req.raw, ASSISTANT_MAX_BODY_BYTES);
          const parsed = assistantSendBodySchema.safeParse(raw);
          if (!parsed.success) {
            throw new ValidationException({ where: 'body', issues: parsed.error.issues });
          }
          const { run } = assistant.prepare(currentAdmin(http), parsed.data);

          // The reply streams as NDJSON. Closing the request (Stop, tab closed) aborts the model call.
          const abort = new AbortController();
          http.req.raw.signal?.addEventListener('abort', () => abort.abort(), { once: true });
          const encoder = new TextEncoder();
          const body = new ReadableStream<Uint8Array>({
            start(controller) {
              let open = true;
              const emit = (event: AssistantStreamEvent) => {
                if (!open) return;
                try {
                  controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
                } catch {
                  open = false;
                }
              };
              void run(emit, abort.signal).finally(() => {
                if (!open) return;
                open = false;
                try {
                  controller.close();
                } catch {
                  /* already closed by the client */
                }
              });
            },
            cancel() {
              abort.abort();
            },
          });
          return new Response(body, {
            status: 200,
            headers: {
              'content-type': 'application/x-ndjson; charset=utf-8',
              'cache-control': 'no-store',
              'x-accel-buffering': 'no',
            },
          });
        },
        { guards: [AssistantReadyGuard, AssistantRateGuard] },
      ),
    ];
  },
);
