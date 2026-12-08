import {
  idParamSchema,
  issueListQuerySchema,
  pageQuerySchema,
  updateIssueBodySchema,
} from '@app/shared';
import { defineController } from '../../core/index.ts';
import { AuthGuard, CsrfGuard } from '../auth/auth.guard.ts';
import { ErrorsService } from './errors.service.ts';

export const ErrorsController = defineController(
  '/api/issues',
  { guards: [AuthGuard, CsrfGuard] },
  ({ inject, route }) => {
    const errors = inject(ErrorsService);
    return [
      route.get('/', ({ query }) => errors.list(query), {
        schemas: { query: issueListQuerySchema },
      }),
      route.get('/:id', ({ params }) => errors.get(params.id), {
        schemas: { params: idParamSchema },
      }),
      route.patch('/:id', ({ params, body }) => errors.setStatus(params.id, body), {
        schemas: { params: idParamSchema, body: updateIssueBodySchema },
      }),
      route.get('/:id/occurrences', ({ params, query }) => errors.occurrences(params.id, query), {
        schemas: { params: idParamSchema, query: pageQuerySchema },
      }),
    ];
  },
);
