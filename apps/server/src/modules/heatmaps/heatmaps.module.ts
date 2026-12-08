import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AuthModule } from '../auth/auth.module.ts';
import { ProjectsModule } from '../projects/projects.module.ts';
import { HeatmapsController } from './heatmaps.controller.ts';
import { HeatmapsRepo } from './heatmaps.repo.ts';
import { HeatmapsService } from './heatmaps.service.ts';

export const HeatmapsModule = defineModule({
  name: 'HeatmapsModule',
  imports: [DatabaseModule, AuthModule, ProjectsModule],
  providers: [HeatmapsRepo, HeatmapsService],
  controllers: [HeatmapsController],
  exports: [HeatmapsService],
});
