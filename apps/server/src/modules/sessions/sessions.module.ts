import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AuthModule } from '../auth/auth.module.ts';
import { SessionsController } from './sessions.controller.ts';
import { SessionsRepo } from './sessions.repo.ts';
import { SessionsService } from './sessions.service.ts';

export const SessionsModule = defineModule({
  name: 'SessionsModule',
  imports: [DatabaseModule, AuthModule],
  providers: [SessionsRepo, SessionsService],
  controllers: [SessionsController],
  exports: [SessionsService],
});
