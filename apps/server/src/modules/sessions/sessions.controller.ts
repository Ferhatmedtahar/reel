import { sessionListQuerySchema } from '@app/shared';
import { z } from 'zod';
import { defineController } from '../../core/index.ts';
import { AuthGuard, CsrfGuard } from '../auth/auth.guard.ts';
import { SessionsService } from './sessions.service.ts';

const params = z.object({ sessionId: z.string().min(1).max(128) });

export const SessionsController = defineController(
  '/api/sessions',
  { guards: [AuthGuard, CsrfGuard] },
  ({ inject, route }) => {
    const sessions = inject(SessionsService);
    return [
      route.get('/', ({ query }) => sessions.list(query), {
        schemas: { query: sessionListQuerySchema },
      }),
      route.get('/:sessionId', ({ params: p }) => sessions.get(p.sessionId), {
        schemas: { params },
      }),
      route.get('/:sessionId/timeline', ({ params: p }) => sessions.timeline(p.sessionId), {
        schemas: { params },
      }),
    ];
  },
);
