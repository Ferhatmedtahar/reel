import { createMarkBodySchema, updateMarkBodySchema } from '@app/shared';
import { z } from 'zod';
import { defineController } from '../../core/index.ts';
import { AuthGuard, CsrfGuard, currentAdmin } from '../auth/auth.guard.ts';
import { MarksService } from './marks.service.ts';

const sessionParams = z.object({ sessionId: z.string().min(1).max(128) });
const markParams = sessionParams.extend({ id: z.string().min(1).max(64) });

export const MarksController = defineController(
  '/api/sessions/:sessionId/marks',
  { guards: [AuthGuard, CsrfGuard] },
  ({ inject, route }) => {
    const marks = inject(MarksService);
    return [
      route.get('/', ({ params }) => ({ items: marks.list(params.sessionId), nextCursor: null }), {
        schemas: { params: sessionParams },
      }),
      route.post(
        '/',
        ({ http, params, body }) => {
          http.status(201);
          return marks.create(params.sessionId, currentAdmin(http).id, body);
        },
        { schemas: { params: sessionParams, body: createMarkBodySchema } },
      ),
      route.patch(
        '/:id',
        ({ params, body }) => marks.updateNote(params.sessionId, params.id, body.note),
        {
          schemas: { params: markParams, body: updateMarkBodySchema },
        },
      ),
      route.delete('/:id', ({ params }) => marks.remove(params.sessionId, params.id), {
        schemas: { params: markParams },
      }),
    ];
  },
);
