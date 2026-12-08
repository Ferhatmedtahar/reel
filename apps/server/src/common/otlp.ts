import type { OtlpStatus } from '@app/shared';
import { Config } from '../config/config.ts';
import { defineProvider } from '../core/index.ts';
import { LoggerProvider } from './logger.ts';
import { Counter, Gauge, Histogram, MetricsProvider, type AnyMetric } from './metrics.ts';

const VERSION = process.env.APP_VERSION ?? '0.0.0';
const MAX_QUEUE = 5000;
const BATCH = 500;
const LOGS_EVERY_MS = 5_000;
const METRICS_EVERY_MS = 60_000;
const TIMEOUT_MS = 10_000;
const MAX_ATTEMPTS = 3;

export type Severity = 'debug' | 'info' | 'warn' | 'error';
type AttrValue = string | number | boolean | null | undefined;

export interface OtlpLog {
  ts: number;
  severity: Severity;
  body: string;
  traceId?: string | null;
  attrs: Record<string, AttrValue>;
}

/** OTLP severity numbers (logs data model). */
const SEVERITY: Record<Severity, number> = { debug: 5, info: 9, warn: 13, error: 17 };
const nanos = (ms: number) => `${Math.round(ms)}000000`;

function attr(key: string, v: AttrValue) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'boolean') return { key, value: { boolValue: v } };
  if (typeof v === 'number') {
    return Number.isInteger(v)
      ? { key, value: { intValue: String(v) } }
      : { key, value: { doubleValue: v } };
  }
  return { key, value: { stringValue: v } };
}
const attrs = (o: Record<string, AttrValue>) =>
  Object.entries(o)
    .map(([k, v]) => attr(k, v))
    .filter((a) => a !== null);

/** `k=v,k2=v2` (OTEL_EXPORTER_OTLP_HEADERS), values URL-decoded. */
export function parseHeaders(raw: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (raw ?? '').split(',')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    const key = part.slice(0, i).trim();
    let value = part.slice(i + 1).trim();
    try {
      value = decodeURIComponent(value);
    } catch {
      // keep it as written
    }
    if (key) out[key] = value;
  }
  return out;
}

/** OTLP/JSON for the metrics registry: counters as cumulative sums, gauges, histograms. */
export function encodeMetrics(metrics: AnyMetric[], now: number, start: number) {
  const time = { startTimeUnixNano: nanos(start), timeUnixNano: nanos(now) };
  return metrics
    .map((m) => {
      const base = { name: m.name, description: m.help };
      if (m instanceof Histogram) {
        const points = m.entries().map(({ labels, value }) => {
          // OTLP buckets are per-interval counts, Prometheus buckets are cumulative.
          const perBucket = value.buckets.map((c, i) => c - (i > 0 ? value.buckets[i - 1]! : 0));
          return {
            ...time,
            attributes: attrs(labels),
            count: String(value.count),
            sum: value.sum,
            bucketCounts: [...perBucket, value.count - (value.buckets.at(-1) ?? 0)].map(String),
            explicitBounds: m.bounds,
          };
        });
        return points.length
          ? { ...base, unit: 's', histogram: { dataPoints: points, aggregationTemporality: 2 } }
          : null;
      }
      const points = m.entries().map(({ labels, value }) => ({
        ...time,
        attributes: attrs(labels),
        asDouble: value,
      }));
      if (points.length === 0) return null;
      if (m instanceof Gauge) return { ...base, gauge: { dataPoints: points } };
      if (m instanceof Counter) {
        return {
          ...base,
          sum: { dataPoints: points, aggregationTemporality: 2, isMonotonic: true },
        };
      }
      return null;
    })
    .filter((x) => x !== null);
}

/**
 * Pushes logs and metrics over OTLP/HTTP JSON to any OpenTelemetry endpoint. Off unless
 * OTEL_EXPORTER_OTLP_ENDPOINT is set. Bounded queue (oldest dropped, counted), a few retries with backoff,
 * a final flush on shutdown. It never blocks or fails a request.
 */
export const OtlpExporter = defineProvider('OtlpExporter', (inject) => {
  const config = inject(Config);
  const logger = inject(LoggerProvider);
  const metrics = inject(MetricsProvider);
  const endpoint = config.OTEL_EXPORTER_OTLP_ENDPOINT?.replace(/\/+$/, '') ?? null;
  const headers = {
    'content-type': 'application/json',
    ...parseHeaders(config.OTEL_EXPORTER_OTLP_HEADERS),
  };
  const signals = new Set(config.OTLP_SIGNALS);
  const start = Date.now() - process.uptime() * 1000;
  const resource = {
    attributes: attrs({
      'service.name': config.OTEL_SERVICE_NAME,
      'service.version': VERSION,
      'telemetry.sdk.name': 'replay-otlp',
      'telemetry.sdk.language': 'nodejs',
    }),
  };

  let queue: OtlpLog[] = [];
  let retry: { batch: OtlpLog[]; attempts: number; at: number } | null = null;
  const stats = {
    sent: 0,
    dropped: 0,
    lastSuccessAt: null as number | null,
    lastError: null as string | null,
    lastErrorAt: null as number | null,
  };
  const timers: NodeJS.Timeout[] = [];
  let busy = false;

  const drop = (n: number) => {
    stats.dropped += n;
    metrics.otlpDropped.inc({}, n);
  };

  async function post(signal: 'logs' | 'metrics', body: unknown): Promise<boolean> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${endpoint}/v1/${signal}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`collector answered ${res.status}`);
      stats.lastSuccessAt = Date.now();
      metrics.otlpExports.inc({ signal, result: 'ok' });
      return true;
    } catch (err) {
      stats.lastError = err instanceof Error ? err.message : String(err);
      stats.lastErrorAt = Date.now();
      metrics.otlpExports.inc({ signal, result: 'error' });
      logger.warn({ signal, err: stats.lastError }, 'OTLP export failed');
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  const logsBody = (batch: OtlpLog[]) => ({
    resourceLogs: [
      {
        resource,
        scopeLogs: [
          {
            scope: { name: 'replay', version: VERSION },
            logRecords: batch.map((l) => ({
              timeUnixNano: nanos(l.ts),
              observedTimeUnixNano: nanos(Date.now()),
              severityNumber: SEVERITY[l.severity],
              severityText: l.severity.toUpperCase(),
              body: { stringValue: l.body },
              attributes: attrs(l.attrs),
              ...(l.traceId && /^[0-9a-f]{32}$/.test(l.traceId) ? { traceId: l.traceId } : {}),
            })),
          },
        ],
      },
    ],
  });

  async function flushLogs(): Promise<void> {
    if (!endpoint || busy) return;
    busy = true;
    try {
      if (retry && Date.now() >= retry.at) {
        const r = retry;
        retry = null;
        if (await post('logs', logsBody(r.batch))) stats.sent += r.batch.length;
        else if (r.attempts + 1 >= MAX_ATTEMPTS) drop(r.batch.length);
        else retry = { ...r, attempts: r.attempts + 1, at: Date.now() + 2 ** r.attempts * 10_000 };
      }
      while (!retry && queue.length > 0) {
        const batch = queue.slice(0, BATCH);
        queue = queue.slice(BATCH);
        if (await post('logs', logsBody(batch))) stats.sent += batch.length;
        else retry = { batch, attempts: 1, at: Date.now() + 10_000 };
      }
    } finally {
      busy = false;
    }
  }

  async function flushMetrics(): Promise<void> {
    if (!endpoint || !signals.has('metrics')) return;
    metrics.sampleProcess();
    const now = Date.now();
    await post('metrics', {
      resourceMetrics: [
        {
          resource,
          scopeMetrics: [
            {
              scope: { name: 'replay', version: VERSION },
              metrics: encodeMetrics(metrics.all(), now, start),
            },
          ],
        },
      ],
    });
  }

  if (endpoint) {
    if (signals.has('logs'))
      timers.push(setInterval(() => void flushLogs(), LOGS_EVERY_MS).unref());
    if (signals.has('metrics')) {
      timers.push(setInterval(() => void flushMetrics(), METRICS_EVERY_MS).unref());
    }
  }

  return {
    enabled: endpoint !== null,
    /** Queues one log record. A no-op when logs are not exported. */
    log(record: OtlpLog): void {
      if (!endpoint || !signals.has('logs')) return;
      if (queue.length >= MAX_QUEUE) {
        queue.shift();
        drop(1);
      }
      queue.push(record);
    },
    includeUserId: config.OTLP_INCLUDE_USER_ID,
    flushLogs,
    flushMetrics,
    status(): OtlpStatus {
      let shown: string | null = null;
      if (endpoint) {
        const u = new URL(endpoint);
        shown = `${u.protocol}//${u.host}`;
      }
      return {
        enabled: endpoint !== null,
        endpoint: shown,
        signals: [...signals],
        queued: queue.length + (retry?.batch.length ?? 0),
        ...stats,
      };
    },
    async onShutdown(): Promise<void> {
      for (const t of timers) clearInterval(t);
      if (!endpoint) return;
      const deadline = new Promise((r) => setTimeout(r, 3000).unref());
      await Promise.race([Promise.all([flushLogs(), flushMetrics()]), deadline]);
    },
  };
});
