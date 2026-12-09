import { CommonModule } from '../../common/common.module.ts';
import { ConfigModule } from '../../config/config.module.ts';
import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AuthModule } from '../auth/auth.module.ts';
import { SettingsController } from './settings.controller.ts';
import { SettingsRepo } from './settings.repo.ts';
import { SettingsService } from './settings.service.ts';

export const SettingsModule = defineModule({
  name: 'SettingsModule',
  imports: [ConfigModule, CommonModule, DatabaseModule, AuthModule],
  providers: [SettingsRepo, SettingsService],
  controllers: [SettingsController],
  exports: [SettingsService],
});
