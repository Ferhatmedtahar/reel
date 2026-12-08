import { statSync } from 'node:fs';
import { join } from 'node:path';
import type { IntegrationsStatus } from '@app/shared';
import { MetricsProvider } from '../../common/metrics.ts';
import { OtlpExporter } from '../../common/otlp.ts';
import { Config } from '../../config/config.ts';
import { defineProvider } from '../../core/index.ts';
import { ObservabilityRepo } from './observability.repo.ts';

const VERSION = process.env.APP_VERSION ?? '0.0.0';
/** Storage gauges cost a stat and two aggregate reads: once per 30 s is plenty for any scrape interval. */
const STORAGE_EVERY_MS = 30_000;

const fileSize = (path: string) => {
  try {
    return statSync(path).size;
  } catch {
    return 0;
  }
};

/** The app's own health, for Prometheus to scrape and for the Integrations page to show. */
export const ObservabilityService = defineProvider('ObservabilityService', (inject) => {
  const config = inject(Config);
  const metrics = inject(MetricsProvider);
  const otlp = inject(OtlpExporter);
  const repo = inject(ObservabilityRepo);
  const base = config.PUBLIC_URL.replace(/\/+$/, '');
  const dbFile = join(config.DATA_DIR, 'app.db');
  let storageAt = 0;

  const refreshStorage = (now: number) => {
    if (now - storageAt < STORAGE_EVERY_MS) return;
    storageAt = now;
    metrics.dbBytes.set(fileSize(dbFile) + fileSize(`${dbFile}-wal`) + fileSize(`${dbFile}-shm`));
    metrics.replayBytes.set(repo.replayBytes());
    metrics.projects.set(repo.projectCount());
  };

  return {
    /** Prometheus text format. The storage gauges are refreshed here, not on a timer: no scrape, no cost. */
    scrape(now = Date.now()): string {
      refreshStorage(now);
      return metrics.render();
    },

    status(): IntegrationsStatus {
      return {
        version: VERSION,
        serviceName: config.OTEL_SERVICE_NAME,
        publicUrl: base,
        metrics: { enabled: !!config.METRICS_TOKEN, url: `${base}/metrics` },
        otlp: otlp.status(),
        mcp: { enabled: config.MCP_ENABLED, url: `${base}/mcp` },
        logs: { format: 'json', destination: 'stdout' },
        health: { url: `${base}/health` },
      };
    },
  };
});
