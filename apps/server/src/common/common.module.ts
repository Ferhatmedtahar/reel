import { ConfigModule } from '../config/config.module.ts';
import { defineModule } from '../core/index.ts';
import { LoggerProvider } from './logger.ts';
import { LoggingInterceptor } from './logging.interceptor.ts';
import { MetricsProvider } from './metrics.ts';
import { OtlpExporter } from './otlp.ts';

export const CommonModule = defineModule({
  name: 'CommonModule',
  imports: [ConfigModule],
  providers: [LoggerProvider, LoggingInterceptor, MetricsProvider, OtlpExporter],
  exports: [LoggerProvider, LoggingInterceptor, MetricsProvider, OtlpExporter],
});
