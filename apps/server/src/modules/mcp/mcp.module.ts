import { CommonModule } from '../../common/common.module.ts';
import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AnalyticsModule } from '../analytics/analytics.module.ts';
import { ErrorsModule } from '../errors/errors.module.ts';
import { HeatmapsModule } from '../heatmaps/heatmaps.module.ts';
import { OAuthModule } from '../oauth/oauth.module.ts';
import { ProjectsModule } from '../projects/projects.module.ts';
import { ReplayModule } from '../replay/replay.module.ts';
import { SessionsModule } from '../sessions/sessions.module.ts';
import { UsersModule } from '../users/users.module.ts';
import { McpController } from './mcp.controller.ts';
import { McpLimits } from './mcp.guard.ts';
import { McpRepo } from './mcp.repo.ts';
import { McpService } from './mcp.service.ts';

/** Read-only MCP server for AI agents, behind the OAuth module's tokens. */
export const McpModule = defineModule({
  name: 'McpModule',
  imports: [
    CommonModule,
    DatabaseModule,
    OAuthModule,
    ProjectsModule,
    SessionsModule,
    ReplayModule,
    ErrorsModule,
    AnalyticsModule,
    HeatmapsModule,
    UsersModule,
  ],
  providers: [McpRepo, McpService, McpLimits],
  controllers: [McpController],
  /** The assistant runs the same tools in process (`McpService.local`). */
  exports: [McpService],
});
