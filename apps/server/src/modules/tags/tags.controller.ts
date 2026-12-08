import { createTagBodySchema, pageQuerySchema } from '@app/shared';
import { z } from 'zod';
import { defineController } from '../../core/index.ts';
import { AuthGuard, CsrfGuard } from '../auth/auth.guard.ts';
import { TagsService } from './tags.service.ts';

const projectParams = z.object({ projectId: z.string().min(1).max(64) });
const projectTagParams = projectParams.extend({ id: z.string().min(1).max(64) });
const sessionParams = z.object({ sessionId: z.string().min(1).max(128) });
const sessionTagParams = sessionParams.extend({ tagId: z.string().min(1).max(64) });

export const ProjectTagsController = defineController(
  '/api/projects/:projectId/tags',
  { guards: [AuthGuard, CsrfGuard] },
  ({ inject, route }) => {
    const tags = inject(TagsService);
    return [
      route.get('/', ({ params, query }) => tags.list(params.projectId, query), {
        schemas: { params: projectParams, query: pageQuerySchema },
      }),
      route.post(
        '/',
        ({ http, params, body }) => {
          http.status(201);
          return tags.create(params.projectId, body.name);
        },
        { schemas: { params: projectParams, body: createTagBodySchema } },
      ),
      route.delete('/:id', ({ params }) => tags.remove(params.projectId, params.id), {
        schemas: { params: projectTagParams },
      }),
    ];
  },
);

export const SessionTagsController = defineController(
  '/api/sessions/:sessionId/tags',
  { guards: [AuthGuard, CsrfGuard] },
  ({ inject, route }) => {
    const tags = inject(TagsService);
    return [
      // A session carries a handful of tags, so this is a plain list.
      route.get(
        '/',
        ({ params }) => ({ items: tags.listForSession(params.sessionId), nextCursor: null }),
        {
          schemas: { params: sessionParams },
        },
      ),
      route.put('/:tagId', ({ params }) => tags.attach(params.sessionId, params.tagId), {
        schemas: { params: sessionTagParams },
      }),
      route.delete('/:tagId', ({ params }) => tags.detach(params.sessionId, params.tagId), {
        schemas: { params: sessionTagParams },
      }),
    ];
  },
);
