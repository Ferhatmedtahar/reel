import { heatmapQuerySchema } from '@app/shared';
import { defineController } from '../../core/index.ts';
import { AuthGuard, CsrfGuard } from '../auth/auth.guard.ts';
import { HeatmapsService } from './heatmaps.service.ts';

export const HeatmapsController = defineController(
  '/api/heatmaps',
  { guards: [AuthGuard, CsrfGuard] },
  ({ inject, route }) => {
    const heatmaps = inject(HeatmapsService);
    return [
      route.get('/', ({ query }) => heatmaps.get(query), {
        schemas: { query: heatmapQuerySchema },
      }),
    ];
  },
);
