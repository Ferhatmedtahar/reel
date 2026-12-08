import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AuthModule } from '../auth/auth.module.ts';
import { ProjectsModule } from '../projects/projects.module.ts';
import { UsersController } from './users.controller.ts';
import { UsersRepo } from './users.repo.ts';
import { UsersService } from './users.service.ts';

export const UsersModule = defineModule({
  name: 'UsersModule',
  imports: [DatabaseModule, AuthModule, ProjectsModule],
  providers: [UsersRepo, UsersService],
  controllers: [UsersController],
  exports: [UsersService],
});
