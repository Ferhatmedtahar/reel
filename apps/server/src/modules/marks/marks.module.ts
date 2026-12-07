import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AuthModule } from '../auth/auth.module.ts';
import { SessionsModule } from '../sessions/sessions.module.ts';
import { MarksController } from './marks.controller.ts';
import { MarksRepo } from './marks.repo.ts';
import { MarksService } from './marks.service.ts';

export const MarksModule = defineModule({
  name: 'MarksModule',
  imports: [DatabaseModule, AuthModule, SessionsModule],
  providers: [MarksRepo, MarksService],
  controllers: [MarksController],
  exports: [MarksService],
});
