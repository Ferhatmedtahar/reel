import { CommonModule } from '../../common/common.module.ts';
import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AlertsModule } from '../alerts/alerts.module.ts';
import { AuthModule } from '../auth/auth.module.ts';
import { ProjectsModule } from '../projects/projects.module.ts';
import { ErrorsController } from './errors.controller.ts';
import { ErrorsRepo } from './errors.repo.ts';
import { ErrorsService } from './errors.service.ts';

export const ErrorsModule = defineModule({
  name: 'ErrorsModule',
  imports: [CommonModule, DatabaseModule, AuthModule, ProjectsModule, AlertsModule],
  providers: [ErrorsRepo, ErrorsService],
  controllers: [ErrorsController],
  exports: [ErrorsService],
});
