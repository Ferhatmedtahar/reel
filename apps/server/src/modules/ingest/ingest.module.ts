import { CommonModule } from '../../common/common.module.ts';
import { ConfigModule } from '../../config/config.module.ts';
import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AlertsModule } from '../alerts/alerts.module.ts';
import { ErrorsModule } from '../errors/errors.module.ts';
import { ProjectsModule } from '../projects/projects.module.ts';
import { IngestController } from './ingest.controller.ts';
import {
  IngestIpRateLimitGuard,
  IngestKeyRateLimitGuard,
  IngestLimits,
  IngestOriginGuard,
  ProjectKeyGuard,
} from './ingest.guard.ts';
import { IngestRepo } from './ingest.repo.ts';
import { IngestService } from './ingest.service.ts';

export const IngestModule = defineModule({
  name: 'IngestModule',
  imports: [ConfigModule, CommonModule, DatabaseModule, ProjectsModule, ErrorsModule, AlertsModule],
  providers: [
    IngestRepo,
    IngestService,
    IngestLimits,
    IngestIpRateLimitGuard,
    ProjectKeyGuard,
    IngestOriginGuard,
    IngestKeyRateLimitGuard,
  ],
  controllers: [IngestController],
  // The replay endpoint is guarded exactly like /v1/e.
  exports: [
    IngestLimits,
    IngestIpRateLimitGuard,
    ProjectKeyGuard,
    IngestOriginGuard,
    IngestKeyRateLimitGuard,
  ],
});
