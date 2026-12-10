import {
  alertProjectQuerySchema,
  idParamSchema,
  pageQuerySchema,
  testAlertBodySchema,
  updateAlertRuleBodySchema,
} from '@app/shared';
import { defineController } from '../../core/index.ts';
import { AuthGuard, CsrfGuard } from '../auth/auth.guard.ts';
import { AlertsScheduler } from './alerts.scheduler.ts';
import { AlertsService } from './alerts.service.ts';

export const AlertsController = defineController(
  '/api/alerts',
  { guards: [AuthGuard, CsrfGuard] },
  ({ inject, route }) => {
    const alerts = inject(AlertsService);
    inject(AlertsScheduler); // starts the timer at boot
    return [
      route.get('/channels', () => alerts.channels()),
      route.get(
        '/rules',
        ({ query }) => ({ items: alerts.rules(query.projectId), nextCursor: null }),
        {
          schemas: { query: alertProjectQuerySchema },
        },
      ),
      route.patch('/rules/:id', ({ params, body }) => alerts.updateRule(params.id, body), {
        schemas: { params: idParamSchema, body: updateAlertRuleBodySchema },
      }),
      route.post('/test', ({ body }) => alerts.sendTest(body.channel), {
        schemas: { body: testAlertBodySchema },
      }),
      route.get('/deliveries', ({ query }) => alerts.deliveries(query.projectId, query), {
        schemas: { query: alertProjectQuerySchema.extend(pageQuerySchema.shape) },
      }),
    ];
  },
);
