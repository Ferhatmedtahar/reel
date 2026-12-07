import { ConfigModule } from '../config/config.module.ts';
import { defineModule } from '../core/index.ts';
import { LoggerProvider } from './logger.ts';
import { LoggingInterceptor } from './logging.interceptor.ts';

export const CommonModule = defineModule({
  name: 'CommonModule',
  imports: [ConfigModule],
  providers: [LoggerProvider, LoggingInterceptor],
  exports: [LoggerProvider, LoggingInterceptor],
});
