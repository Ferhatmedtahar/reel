import { idParamSchema, pagedRangeQuerySchema, pageQuerySchema } from '@app/shared';
import { defineController } from '../../core/index.ts';
import { AuthGuard, CsrfGuard } from '../auth/auth.guard.ts';
import { UsersService } from './users.service.ts';

export const UsersController = defineController(
  '/api/users',
  { guards: [AuthGuard, CsrfGuard] },
  ({ inject, route }) => {
    const users = inject(UsersService);
    return [
      route.get('/', ({ query }) => users.list(query), {
        schemas: { query: pagedRangeQuerySchema },
      }),
      route.get('/:id', ({ params }) => users.get(params.id), {
        schemas: { params: idParamSchema },
      }),
      route.get('/:id/sessions', ({ params, query }) => users.sessions(params.id, query), {
        schemas: { params: idParamSchema, query: pageQuerySchema },
      }),
    ];
  },
);
