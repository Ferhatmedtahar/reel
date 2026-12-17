import { CommonModule } from '../../common/common.module.ts';
import { ConfigModule } from '../../config/config.module.ts';
import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AnalyticsModule } from '../analytics/analytics.module.ts';
import { AuthModule } from '../auth/auth.module.ts';
import { ErrorsModule } from '../errors/errors.module.ts';
import { McpModule } from '../mcp/mcp.module.ts';
import { ProjectsModule } from '../projects/projects.module.ts';
import { SessionsModule } from '../sessions/sessions.module.ts';
import { SettingsModule } from '../settings/settings.module.ts';
import { AssistantController } from './assistant.controller.ts';
import { AssistantLimits, AssistantRateGuard, AssistantReadyGuard } from './assistant.guard.ts';
import { AssistantRetentionJob } from './assistant.job.ts';
import { AssistantModel } from './assistant.model.ts';
import { AssistantRepo } from './assistant.repo.ts';
import { AssistantService } from './assistant.service.ts';

/** The dashboard chat: Gemini with our MCP tools run in process, chats stored per project. */
export const AssistantModule = defineModule({
  name: 'AssistantModule',
  imports: [
    ConfigModule,
    CommonModule,
    DatabaseModule,
    AuthModule,
    SettingsModule,
    ProjectsModule,
    AnalyticsModule,
    ErrorsModule,
    SessionsModule,
    McpModule,
  ],
  providers: [
    AssistantRepo,
    AssistantModel,
    AssistantService,
    AssistantLimits,
    AssistantReadyGuard,
    AssistantRateGuard,
    AssistantRetentionJob,
  ],
  controllers: [AssistantController],
});
