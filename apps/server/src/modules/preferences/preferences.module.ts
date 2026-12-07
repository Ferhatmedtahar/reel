import { defineModule } from '../../core/index.ts';
import { DatabaseModule } from '../../database/database.module.ts';
import { AuthModule } from '../auth/auth.module.ts';
import { PreferencesController } from './preferences.controller.ts';
import { PreferencesRepo } from './preferences.repo.ts';
import { PreferencesService } from './preferences.service.ts';

export const PreferencesModule = defineModule({
  name: 'PreferencesModule',
  imports: [DatabaseModule, AuthModule],
  providers: [PreferencesRepo, PreferencesService],
  controllers: [PreferencesController],
  exports: [PreferencesService],
});
