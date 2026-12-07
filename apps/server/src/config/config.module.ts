import { defineModule } from '../core/index.ts';
import { Config } from './config.ts';

export const ConfigModule = defineModule({
  name: 'ConfigModule',
  providers: [Config],
  exports: [Config],
});
