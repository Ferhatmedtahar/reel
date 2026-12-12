import { ProjectsModule } from '../projects/projects.module.ts';
import { ConfigModule } from '../../config/config.module.ts';
import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AuthModule } from '../auth/auth.module.ts';
import { IngestModule } from '../ingest/ingest.module.ts';
import { ReplayIngestController, ReplayReadController } from './replay.controller.ts';
import { ReplayRepo } from './replay.repo.ts';
import { ReplayService } from './replay.service.ts';
import { ReplayStorage } from './replay-storage.ts';

export const ReplayModule = defineModule({
  name: 'ReplayModule',
  imports: [ConfigModule, DatabaseModule, AuthModule, IngestModule, ProjectsModule],
  providers: [ReplayStorage, ReplayRepo, ReplayService],
  controllers: [ReplayIngestController, ReplayReadController],
  exports: [ReplayService, ReplayStorage],
});
