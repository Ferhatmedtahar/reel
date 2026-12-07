import { ConfigModule } from '../../config/config.module.ts';
import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { HealthController } from './health.controller.ts';
import { HealthService } from './health.service.ts';

export const HealthModule = defineModule({
  name: 'HealthModule',
  imports: [ConfigModule, DatabaseModule],
  providers: [HealthService],
  controllers: [HealthController],
  exports: [HealthService],
});
