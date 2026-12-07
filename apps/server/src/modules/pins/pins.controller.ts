import {
  createPinBodySchema,
  idParamSchema,
  listPinsQuerySchema,
  pageQuerySchema,
  updatePinBodySchema,
} from '@app/shared';
import { defineController } from '../../core/index.ts';
import { AuthGuard, CsrfGuard, currentAdmin } from '../auth/auth.guard.ts';
import { PinsService } from './pins.service.ts';

export const PinsController = defineController(
  '/api/pins',
  { guards: [AuthGuard, CsrfGuard] },
  ({ inject, route }) => {
    const pins = inject(PinsService);
    return [
      route.get('/', ({ http, query }) => pins.list(currentAdmin(http).id, query.kind, query), {
        schemas: { query: pageQuerySchema.extend(listPinsQuerySchema.shape) },
      }),
      route.post(
        '/',
        ({ http, body }) => {
          http.status(201);
          return pins.create(currentAdmin(http).id, body);
        },
        { schemas: { body: createPinBodySchema } },
      ),
      route.patch(
        '/:id',
        ({ http, params, body }) => pins.updateNote(currentAdmin(http).id, params.id, body.note),
        {
          schemas: { params: idParamSchema, body: updatePinBodySchema },
        },
      ),
      route.delete('/:id', ({ http, params }) => pins.remove(currentAdmin(http).id, params.id), {
        schemas: { params: idParamSchema },
      }),
    ];
  },
);
