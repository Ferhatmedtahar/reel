import { ConfigModule } from '../config/config.module.ts';
import { defineModule } from '../core/index.ts';
import { Db } from './database.provider.ts';

export const DatabaseModule = defineModule({
  name: 'DatabaseModule',
  imports: [ConfigModule],
  providers: [Db],
  exports: [Db],
});
