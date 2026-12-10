import { CommonModule } from '../../common/common.module.ts';
import { ConfigModule } from '../../config/config.module.ts';
import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AuthModule } from '../auth/auth.module.ts';
import { ProjectsModule } from '../projects/projects.module.ts';
import { SettingsModule } from '../settings/settings.module.ts';
import { AlertSenderProvider, AlertTiming } from './alert-sender.ts';
import { AlertsController } from './alerts.controller.ts';
import { AlertsRepo } from './alerts.repo.ts';
import { AlertsScheduler } from './alerts.scheduler.ts';
import { AlertsService } from './alerts.service.ts';

export const AlertsModule = defineModule({
  name: 'AlertsModule',
  imports: [ConfigModule, CommonModule, DatabaseModule, AuthModule, ProjectsModule, SettingsModule],
  providers: [AlertsRepo, AlertsService, AlertsScheduler, AlertSenderProvider, AlertTiming],
  controllers: [AlertsController],
  exports: [AlertsService],
});
