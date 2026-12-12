import { PROJECT_KEY_HEADER } from '@app/shared';
import { defineController } from '../../core/index.ts';
import { readEventBatch, readServerBatch } from './ingest.body.ts';
import {
  currentProject,
  IngestIpRateLimitGuard,
  IngestKeyRateLimitGuard,
  IngestOriginGuard,
  ProjectKeyGuard,
} from './ingest.guard.ts';
import { ProjectsService } from '../projects/projects.service.ts';
import { IngestPressureGuard } from './ingest.pressure.ts';
import { IngestService } from './ingest.service.ts';
import { NoBrowserGuard, SecretKeyGuard, ServerKeyRateLimitGuard } from './server.guard.ts';
import { ServerIngestService } from './server-ingest.service.ts';

/**
 * Public endpoints used by the SDK. No cookie auth: the project key is the credential, and it is not
 * secret (it ships in page source), so every request is validated as hostile input.
 */
export const IngestController = defineController('/v1', {}, ({ inject, route }) => {
  const ingest = inject(IngestService);
  const serverIngest = inject(ServerIngestService);
  const projects = inject(ProjectsService);
  return [
    // A preflight carries no project key, so it cannot know the allow-list. The real request enforces it.
    route.options('/e', ({ http }) => {
      http.header('Access-Control-Allow-Origin', http.req.header('origin') ?? '*');
      http.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      http.header(
        'Access-Control-Allow-Headers',
        `content-type, content-encoding, ${PROJECT_KEY_HEADER}`,
      );
      http.header('Access-Control-Max-Age', '86400');
      http.header('Vary', 'Origin');
      return http.body(null, 204);
    }),
    route.post(
      '/e',
      async ({ http }) => {
        const project = currentProject(http);
        const batch = await readEventBatch(http.req.raw);
        ingest.record(project, batch, { userAgent: http.req.header('user-agent') });
        return http.body(null, 202);
      },
      {
        guards: [
          IngestPressureGuard,
          IngestIpRateLimitGuard,
          ProjectKeyGuard,
          IngestOriginGuard,
          IngestKeyRateLimitGuard,
        ],
      },
    ),
    // Recording settings for the SDK. The key travels in the query string (a simple request: no preflight, and
    // the browser may cache it). Not shed under load: a page that cannot read it records with its last copy.
    route.get(
      '/config',
      ({ http }) => {
        http.header('Cache-Control', 'public, max-age=60');
        return projects.recording(currentProject(http).id);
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
    // Backends (`@app/node`). Secret key, no CORS: a browser calling this is refused by NoBrowserGuard.
    route.post(
      '/server',
      async ({ http }) => {
        const project = currentProject(http);
        const batch = await readServerBatch(http.req.raw);
        serverIngest.record(project, batch);
        return http.body(null, 202);
      },
      { guards: [IngestPressureGuard, NoBrowserGuard, SecretKeyGuard, ServerKeyRateLimitGuard] },
    ),
  ];
});
