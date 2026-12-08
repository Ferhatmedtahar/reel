import { CommonModule } from '../../common/common.module.ts';
import { ConfigModule } from '../../config/config.module.ts';
import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AuthModule } from '../auth/auth.module.ts';
import { ProjectsModule } from '../projects/projects.module.ts';
import { AiAccessController } from './ai-access.controller.ts';
import { OAuthController } from './oauth.controller.ts';
import { McpEnabledGuard, OAuthLimits, OAuthRateLimitGuard } from './oauth.guard.ts';
import { OAuthRepo } from './oauth.repo.ts';
import { OAuthService } from './oauth.service.ts';

/** The OAuth 2.1 authorization server and the credentials that may call `/mcp`. */
export const OAuthModule = defineModule({
  name: 'OAuthModule',
  imports: [ConfigModule, CommonModule, DatabaseModule, AuthModule, ProjectsModule],
  providers: [OAuthRepo, OAuthService, OAuthLimits, OAuthRateLimitGuard, McpEnabledGuard],
  controllers: [OAuthController, AiAccessController],
  exports: [OAuthService, McpEnabledGuard],
});
