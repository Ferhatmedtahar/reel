import { rangeQuerySchema, routesQuerySchema } from '@app/shared';
import { defineController } from '../../core/index.ts';
import { AuthGuard, CsrfGuard } from '../auth/auth.guard.ts';
import { AnalyticsService } from './analytics.service.ts';

export const AnalyticsController = defineController(
  '/api/analytics',
  { guards: [AuthGuard, CsrfGuard] },
  ({ inject, route }) => {
    const analytics = inject(AnalyticsService);
    return [
      route.get('/routes', ({ query }) => analytics.routes(query), {
        schemas: { query: routesQuerySchema },
      }),
      route.get('/overview', ({ query }) => analytics.overview(query), {
        schemas: { query: rangeQuerySchema },
      }),
    ];
  },
);
