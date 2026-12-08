import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AuthModule } from '../auth/auth.module.ts';
import { ProjectsModule } from '../projects/projects.module.ts';
import { AnalyticsController } from './analytics.controller.ts';
import { AnalyticsRepo } from './analytics.repo.ts';
import { AnalyticsService } from './analytics.service.ts';

export const AnalyticsModule = defineModule({
  name: 'AnalyticsModule',
  imports: [DatabaseModule, AuthModule, ProjectsModule],
  providers: [AnalyticsRepo, AnalyticsService],
  controllers: [AnalyticsController],
  exports: [AnalyticsService],
});
