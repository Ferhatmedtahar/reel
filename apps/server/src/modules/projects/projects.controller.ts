import {
  createProjectBodySchema,
  idParamSchema,
  pageQuerySchema,
  recordingConfigSchema,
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
      route.get('/:id/status', ({ params }) => projects.status(params.id), {
        schemas: { params: idParamSchema },
      }),
      route.get('/:id/recording', ({ params }) => projects.recording(params.id), {
        schemas: { params: idParamSchema },
      }),
      route.put('/:id/recording', ({ params, body }) => projects.setRecording(params.id, body), {
        schemas: { params: idParamSchema, body: recordingConfigSchema },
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
