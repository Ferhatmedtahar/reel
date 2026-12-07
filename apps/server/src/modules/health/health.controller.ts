import { defineController } from '../../core/index.ts';
import { HealthService } from './health.service.ts';

export const HealthController = defineController('/health', {}, ({ inject, route }) => {
  const health = inject(HealthService);
  return [
    route.get('/', async ({ http }) => {
      const result = await health.check();
      return http.json(result, result.status === 'ok' ? 200 : 503);
    }),
  ];
});
