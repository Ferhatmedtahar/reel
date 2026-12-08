import {
  createProjectBodySchema,
  idParamSchema,
  pageQuerySchema,
  updateProjectBodySchema,
} from '@app/shared';
import { defineController } from '../../core/index.ts';
import { AuthGuard, CsrfGuard } from '../auth/auth.guard.ts';
import { ProjectsService } from './projects.service.ts';

export const ProjectsController = defineController(
  '/api/projects',
  { guards: [AuthGuard, CsrfGuard] },
  ({ inject, route }) => {
    const projects = inject(ProjectsService);
    return [
      route.get('/', ({ query }) => projects.list(query), { schemas: { query: pageQuerySchema } }),
      route.post(
        '/',
        ({ http, body }) => {
          http.status(201);
          return projects.create(body);
        },
        { schemas: { body: createProjectBodySchema } },
      ),
      route.get('/:id', ({ params }) => projects.get(params.id), {
        schemas: { params: idParamSchema },
      }),
      route.patch('/:id', ({ params, body }) => projects.update(params.id, body), {
        schemas: { params: idParamSchema, body: updateProjectBodySchema },
      }),
      route.post('/:id/secret-key', ({ params }) => projects.rotateSecretKey(params.id), {
        schemas: { params: idParamSchema },
      }),
      route.delete('/:id', ({ params }) => projects.remove(params.id), {
        schemas: { params: idParamSchema },
      }),
    ];
  },
);
