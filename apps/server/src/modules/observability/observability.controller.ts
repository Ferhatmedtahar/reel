import { defineController } from '../../core/index.ts';
import { AuthGuard } from '../auth/auth.guard.ts';
import { MetricsTokenGuard } from './observability.guard.ts';
import { ObservabilityService } from './observability.service.ts';

/** `/metrics` for Prometheus (bearer token, not the dashboard cookie). */
export const MetricsController = defineController(
  '/metrics',
  { guards: [MetricsTokenGuard] },
  ({ inject, route }) => {
    const service = inject(ObservabilityService);
    return [
      route.get('/', ({ http }) => {
        http.header('Cache-Control', 'no-store');
        return http.body(service.scrape(), 200, {
          'Content-Type': 'text/plain; version=0.0.4; charset=utf-8',
        });
      }),
    ];
  },
);

/** What the dashboard's Integrations page reads. */
export const IntegrationsController = defineController(
  '/api/integrations',
  { guards: [AuthGuard] },
  ({ inject, route }) => {
    const service = inject(ObservabilityService);
    return [route.get('/status', () => service.status())];
  },
);
