import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { SessionsRepo } from './sessions.repo.ts';
import { SessionsService } from './sessions.service.ts';

export const SessionsModule = defineModule({
  name: 'SessionsModule',
  imports: [DatabaseModule],
  providers: [SessionsRepo, SessionsService],
  exports: [SessionsService],
});
