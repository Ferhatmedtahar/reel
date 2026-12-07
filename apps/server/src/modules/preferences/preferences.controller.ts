import { preferenceBodySchema, preferenceKeyParamsSchema } from '@app/shared';
import { defineController } from '../../core/index.ts';
import { AuthGuard, CsrfGuard, currentAdmin } from '../auth/auth.guard.ts';
import { PreferencesService } from './preferences.service.ts';

export const PreferencesController = defineController(
  '/api/preferences',
  { guards: [AuthGuard, CsrfGuard] },
  ({ inject, route }) => {
    const prefs = inject(PreferencesService);
    return [
      // A small key/value map per admin, not a paged list: the key set is fixed and tiny.
      route.get('/', ({ http }) => prefs.getAll(currentAdmin(http).id)),
      route.put(
        '/:key',
        ({ http, params, body }) => prefs.set(currentAdmin(http).id, params.key, body.value),
        { schemas: { params: preferenceKeyParamsSchema, body: preferenceBodySchema } },
      ),
    ];
  },
);
