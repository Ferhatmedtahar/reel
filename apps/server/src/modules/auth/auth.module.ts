import { ConfigModule } from '../../config/config.module.ts';
import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AuthController } from './auth.controller.ts';
import { AuthGuard, CsrfGuard, LoginLimiter, LoginRateLimitGuard } from './auth.guard.ts';
import { AuthRepo } from './auth.repo.ts';
import { AuthService } from './auth.service.ts';

export const AuthModule = defineModule({
  name: 'AuthModule',
  imports: [ConfigModule, DatabaseModule],
  providers: [AuthRepo, AuthService, AuthGuard, CsrfGuard, LoginLimiter, LoginRateLimitGuard],
  controllers: [AuthController],
  // Other modules protect their routes with these two guards.
  exports: [AuthService, AuthGuard, CsrfGuard],
});
