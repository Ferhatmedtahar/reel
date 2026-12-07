import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AuthModule } from '../auth/auth.module.ts';
import { ProjectsModule } from '../projects/projects.module.ts';
import { SessionsModule } from '../sessions/sessions.module.ts';
import { ProjectTagsController, SessionTagsController } from './tags.controller.ts';
import { TagsRepo } from './tags.repo.ts';
import { TagsService } from './tags.service.ts';

export const TagsModule = defineModule({
  name: 'TagsModule',
  imports: [DatabaseModule, AuthModule, ProjectsModule, SessionsModule],
  providers: [TagsRepo, TagsService],
  controllers: [ProjectTagsController, SessionTagsController],
  exports: [TagsService],
});
