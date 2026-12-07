import { CommonModule } from './common/common.module.ts';
import { ConfigModule } from './config/config.module.ts';
import { defineModule } from './core/index.ts';
import { HealthModule } from './modules/health/health.module.ts';

export const AppModule = defineModule({
  name: 'AppModule',
  imports: [ConfigModule, CommonModule, HealthModule],
});
