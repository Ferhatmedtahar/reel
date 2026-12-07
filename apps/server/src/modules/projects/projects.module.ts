import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AuthModule } from '../auth/auth.module.ts';
import { ProjectsController } from './projects.controller.ts';
import { ProjectsRepo } from './projects.repo.ts';
import { ProjectsService } from './projects.service.ts';

export const ProjectsModule = defineModule({
  name: 'ProjectsModule',
  imports: [DatabaseModule, AuthModule],
  providers: [ProjectsRepo, ProjectsService],
  controllers: [ProjectsController],
  exports: [ProjectsService],
});
