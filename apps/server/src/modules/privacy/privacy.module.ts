import { defineModule } from '../../core/index.ts';
import { CommonModule } from '../../common/common.module.ts';
import { ConfigModule } from '../../config/config.module.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AuthModule } from '../auth/auth.module.ts';
import { OAuthModule } from '../oauth/oauth.module.ts';
import { ProjectsModule } from '../projects/projects.module.ts';
import { ReplayModule } from '../replay/replay.module.ts';
import { SettingsModule } from '../settings/settings.module.ts';
import { PrivacyController } from './privacy.controller.ts';
import { PrivacyRepo } from './privacy.repo.ts';
import { PrivacyService } from './privacy.service.ts';
import { RetentionJob } from './retention.job.ts';

export const PrivacyModule = defineModule({
  name: 'PrivacyModule',
  imports: [
    ConfigModule,
    CommonModule,
    DatabaseModule,
    AuthModule,
    OAuthModule,
    ProjectsModule,
    ReplayModule,
    SettingsModule,
  ],
  providers: [PrivacyRepo, PrivacyService, RetentionJob],
  controllers: [PrivacyController],
  exports: [PrivacyService],
});
