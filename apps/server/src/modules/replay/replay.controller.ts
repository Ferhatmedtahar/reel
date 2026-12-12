import { ProjectsService } from '../projects/projects.service.ts';
import { z } from 'zod';
import { PROJECT_KEY_HEADER } from '@app/shared';
import { defineController } from '../../core/index.ts';
import { AuthGuard, CsrfGuard } from '../auth/auth.guard.ts';
import {
  currentProject,
  IngestIpRateLimitGuard,
  IngestKeyRateLimitGuard,
  IngestOriginGuard,
  ProjectKeyGuard,
} from '../ingest/ingest.guard.ts';
import { readReplayChunk } from './replay.body.ts';
import { ReplayService } from './replay.service.ts';

/** Public endpoint used by the SDK, guarded exactly like `/v1/e`. */
export const ReplayIngestController = defineController('/v1', {}, ({ inject, route }) => {
  const replay = inject(ReplayService);
  const projects = inject(ProjectsService);
  return [
    route.options('/r', ({ http }) => {
      http.header('Access-Control-Allow-Origin', http.req.header('origin') ?? '*');
      http.header('Access-Control-Allow-Methods', 'POST, OPTIONS');
      http.header(
        'Access-Control-Allow-Headers',
        `content-type, content-encoding, ${PROJECT_KEY_HEADER}`,
      );
      http.header('Access-Control-Max-Age', '86400');
      http.header('Vary', 'Origin');
      return http.body(null, 204);
    }),
    route.post(
      '/r',
      async ({ http }) => {
        const project = currentProject(http);
        const chunk = await readReplayChunk(http.req.raw);
        // Recording was switched off for this project. An old cached SDK may still send: accept and drop, so it
        // does not retry. Nothing is stored.
        if (projects.recording(project.id).recordSessions) replay.record(project, chunk);
        return http.body(null, 202);
      },
      {
        guards: [
          IngestIpRateLimitGuard,
          ProjectKeyGuard,
          IngestOriginGuard,
          IngestKeyRateLimitGuard,
        ],
      },
    ),
  ];
});

const sessionParams = z.object({ sessionId: z.string().min(1).max(128) });
const chunkParams = sessionParams.extend({ seq: z.coerce.number().int().min(0).max(100_000) });

/** Dashboard reads: which chunks exist, and the bytes of one. */
export const ReplayReadController = defineController(
  '/api/sessions/:sessionId/replay',
  { guards: [AuthGuard, CsrfGuard] },
  ({ inject, route }) => {
    const replay = inject(ReplayService);
    return [
      route.get('/', ({ params }) => replay.manifest(params.sessionId), {
        schemas: { params: sessionParams },
      }),
      route.get(
        '/:seq',
        ({ params }) => {
          const bytes = replay.chunk(params.sessionId, params.seq);
          // Stored as gzip: send it untouched and let the browser inflate it.
          return new Response(bytes as BodyInit, {
            headers: {
              'content-type': 'application/json',
              'content-encoding': 'gzip',
              'cache-control': 'private, max-age=3600',
            },
          });
        },
        { schemas: { params: chunkParams } },
      ),
    ];
  },
);
