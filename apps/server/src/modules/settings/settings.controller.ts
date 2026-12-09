import { settingBodySchema, settingKeyParamsSchema } from '@app/shared';
import { defineController } from '../../core/index.ts';
import { AuthGuard, CsrfGuard } from '../auth/auth.guard.ts';
import { SettingsService } from './settings.service.ts';

export const SettingsController = defineController(
  '/api/settings',
  { guards: [AuthGuard, CsrfGuard] },
  ({ inject, route }) => {
    const settings = inject(SettingsService);
    return [
      // A fixed, tiny key set: a plain list, not a paged one.
      route.get('/', () => ({ items: settings.list(), nextCursor: null })),
      route.put('/:key', ({ params, body }) => settings.set(params.key, body.value), {
        schemas: { params: settingKeyParamsSchema, body: settingBodySchema },
      }),
    ];
  },
);
