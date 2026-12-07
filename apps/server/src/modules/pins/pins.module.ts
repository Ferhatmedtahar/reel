import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AuthModule } from '../auth/auth.module.ts';
import { PinsController } from './pins.controller.ts';
import { PinsRepo } from './pins.repo.ts';
import { PinsService } from './pins.service.ts';

export const PinsModule = defineModule({
  name: 'PinsModule',
  imports: [DatabaseModule, AuthModule],
  providers: [PinsRepo, PinsService],
  controllers: [PinsController],
  exports: [PinsService],
});
