import { CommonModule } from '../../common/common.module.ts';
import { ConfigModule } from '../../config/config.module.ts';
import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AuthModule } from '../auth/auth.module.ts';
import { IntegrationsController, MetricsController } from './observability.controller.ts';
import { MetricsLimits, MetricsTokenGuard } from './observability.guard.ts';
import { ObservabilityRepo } from './observability.repo.ts';
import { ObservabilityService } from './observability.service.ts';

/** Prometheus scrape endpoint and the integrations status. The OTLP push itself lives in CommonModule. */
export const ObservabilityModule = defineModule({
  name: 'ObservabilityModule',
  imports: [ConfigModule, CommonModule, DatabaseModule, AuthModule],
  providers: [ObservabilityRepo, ObservabilityService, MetricsLimits, MetricsTokenGuard],
  controllers: [MetricsController, IntegrationsController],
});
