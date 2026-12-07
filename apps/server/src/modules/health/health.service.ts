import { access, constants } from 'node:fs/promises';
import type { Health } from '@app/shared';
import { Config } from '../../config/config.ts';
import { defineProvider } from '../../core/index.ts';

const VERSION = process.env.APP_VERSION ?? '0.0.0';

export const HealthService = defineProvider('HealthService', (inject) => {
  const config = inject(Config);
  const indicators: Record<string, () => Promise<boolean>> = {
    disk: () =>
      access(config.DATA_DIR, constants.R_OK | constants.W_OK).then(
        () => true,
        () => false,
      ),
  };
  return {
    /** Other modules register more indicators later (db in M1). */
    addIndicator(name: string, check: () => Promise<boolean>) {
      indicators[name] = check;
    },
    async check(): Promise<Health> {
      const entries = await Promise.all(
        Object.entries(indicators).map(
          async ([name, fn]) => [name, await fn().catch(() => false)] as const,
        ),
      );
      const checks = Object.fromEntries(entries);
      const ok = Object.values(checks).every(Boolean);
      return { status: ok ? 'ok' : 'degraded', version: VERSION, checks };
    },
  };
});
