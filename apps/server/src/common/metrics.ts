import { monitorEventLoopDelay } from 'node:perf_hooks';
import { defineProvider } from '../core/index.ts';

type Labels = Record<string, string>;

/** Most label sets any one metric may hold. A bug that puts ids in labels cannot eat the memory. */
const MAX_SERIES = 2000;
const OVERFLOW: Labels = { overflow: 'true' };

const keyOf = (labels: Labels) =>
  Object.keys(labels)
    .sort()
    .map((k) => `${k}=${labels[k]}`)
    .join(',');

const escape = (v: string) => v.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"');
const fmtLabels = (labels: Labels) => {
  const keys = Object.keys(labels);
  return keys.length === 0 ? '' : `{${keys.map((k) => `${k}="${escape(labels[k]!)}"`).join(',')}}`;
};
const num = (n: number) => (Number.isFinite(n) ? String(n) : n > 0 ? '+Inf' : '-Inf');

abstract class Metric<V> {
  protected series = new Map<string, { labels: Labels; value: V }>();
  constructor(
    readonly name: string,
    readonly help: string,
  ) {}

  protected slot(labels: Labels, init: () => V): { labels: Labels; value: V } {
    const key = keyOf(labels);
    let s = this.series.get(key);
    if (!s) {
      // The overflow series itself is always allowed in, one past the cap.
      if (this.series.size >= MAX_SERIES && labels !== OVERFLOW) return this.slot(OVERFLOW, init);
      s = { labels, value: init() };
      this.series.set(key, s);
    }
    return s;
  }

  entries() {
    return [...this.series.values()];
  }
}

/** Only goes up. Exported as `_total`. */
export class Counter extends Metric<number> {
  readonly type = 'counter';
  inc(labels: Labels = {}, by = 1): void {
    if (by <= 0) return;
    this.slot(labels, () => 0).value += by;
  }
  render(): string[] {
    return this.entries().map((s) => `${this.name}${fmtLabels(s.labels)} ${num(s.value)}`);
  }
}

/** A value read when scraped. */
export class Gauge extends Metric<number> {
  readonly type = 'gauge';
  set(value: number, labels: Labels = {}): void {
    this.slot(labels, () => 0).value = value;
  }
  render(): string[] {
    return this.entries().map((s) => `${this.name}${fmtLabels(s.labels)} ${num(s.value)}`);
  }
}

export interface HistogramValue {
  buckets: number[];
  sum: number;
  count: number;
}

/** Cumulative buckets, in seconds. */
export class Histogram extends Metric<HistogramValue> {
  readonly type = 'histogram';
  constructor(
    name: string,
    help: string,
    readonly bounds: number[],
  ) {
    super(name, help);
  }
  observe(value: number, labels: Labels = {}): void {
    const s = this.slot(labels, () => ({
      buckets: this.bounds.map(() => 0),
      sum: 0,
      count: 0,
    })).value;
    this.bounds.forEach((b, i) => {
      if (value <= b) s.buckets[i]! += 1;
    });
    s.sum += value;
    s.count += 1;
  }
  render(): string[] {
    return this.entries().flatMap(({ labels, value }) => [
      ...this.bounds.map(
        (b, i) => `${this.name}_bucket${fmtLabels({ ...labels, le: num(b) })} ${value.buckets[i]}`,
      ),
      `${this.name}_bucket${fmtLabels({ ...labels, le: '+Inf' })} ${value.count}`,
      `${this.name}_sum${fmtLabels(labels)} ${num(value.sum)}`,
      `${this.name}_count${fmtLabels(labels)} ${value.count}`,
    ]);
  }
}

export type AnyMetric = Counter | Gauge | Histogram;

const LATENCY = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

/**
 * Every metric the app keeps, in memory, process-wide. Product counters are labelled by project id only, so
 * the number of series stays bounded by the number of projects.
 */
export function createMetrics() {
  const loop = monitorEventLoopDelay({ resolution: 20 });
  loop.enable();
  const m = {
    httpRequests: new Counter(
      'app_http_requests_total',
      'HTTP requests by route pattern, method and status.',
    ),
    httpDuration: new Histogram(
      'app_http_request_duration_seconds',
      'HTTP request latency by route pattern.',
      LATENCY,
    ),
    ingestBatches: new Counter(
      'app_ingest_batches_total',
      'Ingest batches by endpoint and result (stored, duplicate, empty, bot).',
    ),
    ingestEvents: new Counter('app_ingest_events_total', 'New events stored, by project and type.'),
    sessions: new Counter('app_sessions_total', 'New sessions, by project.'),
    pageviews: new Counter('app_pageviews_total', 'Page views, by project.'),
    errors: new Counter('app_errors_total', 'Error occurrences, by project and source.'),
    failedRequests: new Counter(
      'app_failed_requests_total',
      'HTTP requests that failed (status >= 400 or no response), by project and source.',
    ),
    frustration: new Counter(
      'app_frustration_clicks_total',
      'Rage and dead clicks, by project and kind.',
    ),
    logs: new Counter(
      'app_logs_total',
      'Console and server logs stored, by project, source and level.',
    ),
    alerts: new Counter('app_alerts_sent_total', 'Alert deliveries by channel and result.'),
    mcpCalls: new Counter('app_mcp_tool_calls_total', 'MCP tool calls by tool and result.'),
    otlpExports: new Counter(
      'app_otlp_exports_total',
      'OTLP export requests by signal and result.',
    ),
    otlpDropped: new Counter(
      'app_otlp_dropped_total',
      'OTLP records dropped (queue full or retries used up).',
    ),
    dbBytes: new Gauge('app_db_size_bytes', 'SQLite database size on disk, including the WAL.'),
    replayBytes: new Gauge('app_replay_storage_bytes', 'Stored replay chunks, gzipped bytes.'),
    projects: new Gauge('app_projects', 'Number of projects.'),
    memory: new Gauge('process_resident_memory_bytes', 'Resident memory of the process.'),
    heap: new Gauge('nodejs_heap_used_bytes', 'V8 heap in use.'),
    cpu: new Counter('process_cpu_seconds_total', 'User and system CPU time.'),
    uptime: new Gauge('process_uptime_seconds', 'Seconds since the process started.'),
    loopLag: new Gauge('nodejs_eventloop_lag_p99_seconds', 'Event loop delay, 99th percentile.'),
  };
  let cpuSeen = 0;

  /** Process figures, refreshed on every read. */
  const sampleProcess = () => {
    const mem = process.memoryUsage();
    m.memory.set(mem.rss);
    m.heap.set(mem.heapUsed);
    const cpu = process.cpuUsage();
    const total = (cpu.user + cpu.system) / 1e6;
    m.cpu.inc({}, total - cpuSeen);
    cpuSeen = total;
    m.uptime.set(process.uptime());
    m.loopLag.set(loop.percentile(99) / 1e9);
  };

  return {
    ...m,
    all: (): AnyMetric[] => Object.values(m),
    sampleProcess,
    /** Prometheus text exposition format 0.0.4. */
    render(): string {
      sampleProcess();
      const lines: string[] = [];
      for (const metric of Object.values(m)) {
        const body = metric.render();
        if (body.length === 0) continue;
        lines.push(
          `# HELP ${metric.name} ${metric.help}`,
          `# TYPE ${metric.name} ${metric.type}`,
          ...body,
        );
      }
      return `${lines.join('\n')}\n`;
    },
    close: () => loop.disable(),
  };
}

export type Metrics = ReturnType<typeof createMetrics>;

export const MetricsProvider = defineProvider('Metrics', () => {
  const metrics = createMetrics();
  return Object.assign(metrics, { onShutdown: () => metrics.close() });
});
