import { afterEach, describe, expect, it } from 'vite-plus/test';
import { Counter, createMetrics, Gauge, Histogram } from './metrics.ts';

describe('metrics', () => {
  let metrics: ReturnType<typeof createMetrics> | null = null;
  afterEach(() => metrics?.close());

  it('renders counters and gauges in the Prometheus text format, escaping label values', () => {
    const c = new Counter('t_total', 'help');
    c.inc({ route: 'a"b\\c\nd' });
    c.inc({ route: 'a"b\\c\nd' }, 2);
    c.inc({}, 0);
    c.inc({}, -5);
    expect(c.render()).toEqual(['t_total{route="a\\"b\\\\c\\nd"} 3']);

    const g = new Gauge('t_g', 'help');
    g.set(5);
    g.set(7);
    g.set(Number.POSITIVE_INFINITY, { k: 'inf' });
    expect(g.render()).toEqual(['t_g 7', 't_g{k="inf"} +Inf']);
  });

  it('keeps histogram buckets cumulative, with +Inf, sum and count', () => {
    const h = new Histogram('t_seconds', 'help', [0.1, 1]);
    h.observe(0.05, { route: '/x' });
    h.observe(0.5, { route: '/x' });
    h.observe(3, { route: '/x' });
    expect(h.render()).toEqual([
      't_seconds_bucket{route="/x",le="0.1"} 1',
      't_seconds_bucket{route="/x",le="1"} 2',
      't_seconds_bucket{route="/x",le="+Inf"} 3',
      't_seconds_sum{route="/x"} 3.55',
      't_seconds_count{route="/x"} 3',
    ]);
  });

  it('caps the series per metric and folds the rest into one overflow series', () => {
    const c = new Counter('t_total', 'help');
    for (let i = 0; i < 2100; i++) c.inc({ id: String(i) });
    const entries = c.entries();
    expect(entries).toHaveLength(2001);
    expect(entries.find((e) => e.labels.overflow === 'true')?.value).toBe(100);
  });

  it('labels with the same keys in another order are one series', () => {
    const c = new Counter('t_total', 'help');
    c.inc({ a: '1', b: '2' });
    c.inc({ b: '2', a: '1' });
    expect(c.entries()).toHaveLength(1);
  });

  it('renders HELP and TYPE once per metric, skips empty ones and always has process figures', () => {
    metrics = createMetrics();
    metrics.sessions.inc({ project: 'p1' });
    const text = metrics.render();
    expect(text).toContain(
      '# HELP app_sessions_total New sessions, by project.\n# TYPE app_sessions_total counter\n',
    );
    expect(text).toContain('app_sessions_total{project="p1"} 1\n');
    expect(text).not.toContain('app_pageviews_total');
    expect(text).toMatch(/process_resident_memory_bytes \d+/);
    expect(text).toMatch(/process_cpu_seconds_total [\d.e-]+/);
    expect(text.endsWith('\n')).toBe(true);
  });
});
