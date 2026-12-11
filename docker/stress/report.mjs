// Merges the load generator's results with the host's resource samples into a Markdown + JSON report.
//   node report.mjs <outDir> <reportsDir> "<cpu model>"
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [outDir, reportsDir, cpuModel = 'unknown'] = process.argv.slice(2);
const load = JSON.parse(readFileSync(join(outDir, 'loadgen.json'), 'utf8'));
const samples = readFileSync(join(outDir, 'samples.jsonl'), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((l) => JSON.parse(l))
  .map((s) => {
    const [cpu, mem] = s.stats.split('|');
    return {
      t: s.t,
      cpu: parseFloat(cpu),
      memMiB: toMiB(mem.split('/')[0].trim()),
      dataBytes: s.dataBytes,
    };
  });

function toMiB(v) {
  const m = /([0-9.]+)\s*([KMG]i?B|B)/.exec(v);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  const unit = m[2][0];
  return unit === 'G' ? n * 1024 : unit === 'M' ? n : unit === 'K' ? n / 1024 : n / 1048576;
}

const mb = (bytes) => (bytes / 1048576).toFixed(1);
const max = (a) => (a.length ? Math.max(...a) : 0);
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

const rows = load.steps.map((s) => {
  const inStep = samples.filter((x) => x.t >= s.startedAt && x.t <= s.endedAt);
  const ok = Object.entries(s.statuses)
    .filter(([k]) => k.endsWith(':202'))
    .reduce((n, [, v]) => n + v, 0);
  const limited = Object.entries(s.statuses)
    .filter(([k]) => k.endsWith(':429'))
    .reduce((n, [, v]) => n + v, 0);
  const failed = Object.entries(s.statuses)
    .filter(([k]) => /:(4(?!29)|5)\d\d$/.test(k))
    .reduce((n, [, v]) => n + v, 0);
  return {
    visitors: s.visitors,
    reqPerSec: s.ingestPerSecond,
    eventsP95: s.eventsMs.p95,
    replayP95: s.replayMs.p95,
    readP95: s.dashboardReadMs.p95,
    cpuAvg: +avg(inStep.map((x) => x.cpu)).toFixed(0),
    cpuMax: +max(inStep.map((x) => x.cpu)).toFixed(0),
    memMax: +max(inStep.map((x) => x.memMiB)).toFixed(0),
    rssMiB: +mb(s.metrics.process_resident_memory_bytes ?? 0),
    appLagMs: +((s.metrics.nodejs_eventloop_lag_p99_seconds ?? 0) * 1000).toFixed(0),
    genLagMs: Math.round(s.loadgenLagP99Ms ?? 0),
    dataMiB: +mb(max(inStep.map((x) => x.dataBytes))),
    ok,
    limited,
    failed: failed + s.networkErrors,
    firstError: s.firstError,
  };
});

const date = new Date().toISOString().slice(0, 10);
const name = `${date}-${load.network}`;
const lines = [
  `# Reel stress test, ${date}`,
  '',
  `- Host CPU: ${cpuModel}`,
  `- App limits: ${load.limits.cpus} CPU, ${load.limits.mem} memory (docker \`cpus\` / \`mem_limit\`)`,
  `- Network: \`${load.network}\` (toxiproxy) · ${load.projects} sites · ${Math.round(load.replayShare * 100)}% of sessions recorded`,
  '- A visitor sends one event batch every 5 s (5-25 events), plus one replay chunk if recorded (first chunk is a',
  '  full page snapshot, about 150 kB before gzip). An admin reads the dashboard every 500 ms during the load.',
  '',
  '| Visitors at once | Ingest req/s | Events p95 | Replay p95 | Dashboard p95 | CPU avg / max | Memory max | RSS | /data | App lag p99 | 202 | 429 | Failed |',
  '|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ...rows.map(
    (r) =>
      `| ${r.visitors} | ${r.reqPerSec} | ${r.eventsP95} ms | ${r.replayP95} ms | ${r.readP95} ms | ${r.cpuAvg}% / ${r.cpuMax}% | ${r.memMax} MiB | ${r.rssMiB} MiB | ${r.dataMiB} MiB | ${r.appLagMs} ms | ${r.ok} | ${r.limited} | ${r.failed} |`,
  ),
  '',
  'CPU is a percentage of one core (200% = two cores busy). Latencies include the simulated network.',
  '429 means the app asked the client to retry later (rate limit or load shedding); the real SDKs retry.',
  ...rows
    .filter((r) => r.genLagMs > 100)
    .map(
      (r) =>
        `- ${r.visitors} visitors: the load generator lagged ${r.genLagMs} ms (p99), so latencies at this step are overstated.`,
    ),
  ...rows
    .filter((r) => r.firstError)
    .map((r) => `- ${r.visitors} visitors, first error: \`${r.firstError}\``),
  '',
];
writeFileSync(join(reportsDir, `${name}.md`), lines.join('\n'));
writeFileSync(
  join(reportsDir, `${name}.json`),
  JSON.stringify({ cpuModel, ...load, samples, rows }, null, 2),
);
console.log(lines.join('\n'));
console.log(`Report: ${join(reportsDir, `${name}.md`)}`);
