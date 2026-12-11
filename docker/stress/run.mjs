// Reel stress test: simulated visitors against a running Reel, through toxiproxy for network conditions.
// Runs inside the `loadgen` container (see compose.yml). No dependencies beyond Node 22.
//
// Env:
//   TARGET       app URL through the proxy           (default http://toxiproxy:8666)
//   DIRECT       app URL without the proxy           (default http://replay:3000)
//   TOXIPROXY    toxiproxy API                       (default http://toxiproxy:8474)
//   ADMIN_PASSWORD, METRICS_TOKEN                     (set by compose.yml)
//   STEPS        visitors:seconds,...                (default 0:30,100:90,500:90,1000:90,2000:90)
//   PROJECTS     sites the visitors are spread over  (default 5)
//   REPLAY_SHARE share of sessions recorded          (default 0.2)
//   NETWORK      lan | broadband | mobile            (default broadband)
//   OUT          output file                         (default /out/loadgen.json)
import { writeFileSync } from 'node:fs';
import { lookup } from 'node:dns/promises';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { gzipSync } from 'node:zlib';
import {
  eventBatch,
  replayChunk,
  replayFirstChunk,
  rng,
  sessionId,
  UA,
  visitorIp,
} from './payloads.mjs';

const env = process.env;
let TARGET = env.TARGET ?? 'http://toxiproxy:8666';
let DIRECT = env.DIRECT ?? 'http://replay:3000';
const TOXIPROXY = env.TOXIPROXY ?? 'http://toxiproxy:8474';
const PASSWORD = env.ADMIN_PASSWORD ?? '';
const METRICS_TOKEN = env.METRICS_TOKEN ?? '';
const PROJECTS = Number(env.PROJECTS ?? 5);
const REPLAY_SHARE = Number(env.REPLAY_SHARE ?? 0.2);
const NETWORK = env.NETWORK ?? 'broadband';
const OUT = env.OUT ?? '/out/loadgen.json';
const STEPS = (env.STEPS || '0:30,100:90,500:90,1000:90,2000:90').split(',').map((s) => {
  const [visitors, seconds] = s.split(':').map(Number);
  return { visitors, seconds };
});
const BATCH_EVERY_MS = 5000;

/** Network profiles. Latency and jitter in ms, applied to responses; rate in kB/s per connection. */
const NETWORKS = {
  lan: [],
  broadband: [{ type: 'latency', attributes: { latency: 40, jitter: 10 } }],
  mobile: [
    { type: 'latency', attributes: { latency: 300, jitter: 100 } },
    { type: 'bandwidth', attributes: { rate: 1000 } },
  ],
};

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (sorted, p) =>
  sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;

// ---- setup -------------------------------------------------------------------------------------------------

async function waitFor(url, what) {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return;
    } catch {}
    await sleep(1000);
  }
  throw new Error(`${what} did not come up at ${url}`);
}

async function setupProxy() {
  await waitFor(`${TOXIPROXY}/version`, 'toxiproxy');
  await fetch(`${TOXIPROXY}/proxies/replay`, { method: 'DELETE' }).catch(() => {});
  const r = await fetch(`${TOXIPROXY}/proxies`, {
    method: 'POST',
    body: JSON.stringify({
      name: 'replay',
      listen: '0.0.0.0:8666',
      upstream: new URL(DIRECT).host,
    }),
  });
  if (!r.ok) throw new Error(`toxiproxy: ${r.status} ${await r.text()}`);
  for (const [i, toxic] of (NETWORKS[NETWORK] ?? []).entries()) {
    const t = await fetch(`${TOXIPROXY}/proxies/replay/toxics`, {
      method: 'POST',
      body: JSON.stringify({ name: `t${i}`, stream: 'downstream', toxicity: 1, ...toxic }),
    });
    if (!t.ok) throw new Error(`toxiproxy toxic: ${t.status} ${await t.text()}`);
  }
}

let cookie = '';
async function api(method, path, body) {
  const r = await fetch(`${DIRECT}${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-requested-with': 'fetch', cookie },
    body: body ? JSON.stringify(body) : undefined,
  });
  const set = r.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json();
}

async function metrics() {
  if (!METRICS_TOKEN) return {};
  // An overloaded app can be slow to answer anything. Try a few times, then report without the numbers
  // instead of losing the whole run.
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(`${DIRECT}/metrics`, {
        headers: { authorization: `Bearer ${METRICS_TOKEN}` },
        signal: AbortSignal.timeout(30_000),
      });
      if (!r.ok) return {};
      const out = {};
      for (const line of (await r.text()).split('\n')) {
        const m =
          /^(process_resident_memory_bytes|nodejs_heap_used_bytes|app_db_size_bytes|app_replay_storage_bytes|process_cpu_seconds_total|nodejs_eventloop_lag_p99_seconds)(?:\{[^}]*\})? ([0-9.e+-]+)$/.exec(
            line,
          );
        if (m) out[m[1]] = Number(m[2]);
      }
      return out;
    } catch {
      await sleep(2000);
    }
  }
  return {};
}

// ---- stats -------------------------------------------------------------------------------------------------

function newStats() {
  return {
    lat: { events: [], replay: [], read: [] },
    status: {},
    bytesSent: 0,
    errors: 0,
    firstError: '',
  };
}
let stats = newStats();
function record(kind, ms, status, bytes) {
  stats.lat[kind].push(ms);
  const key = `${kind}:${status}`;
  stats.status[key] = (stats.status[key] ?? 0) + 1;
  stats.bytesSent += bytes;
}

async function send(kind, path, key, ip, body, gzip) {
  const raw = JSON.stringify(body);
  const payload = gzip ? gzipSync(raw) : raw;
  const headers = {
    'content-type': 'application/json',
    'x-project-key': key,
    'user-agent': UA,
    'x-forwarded-for': ip,
  };
  if (gzip) headers['content-encoding'] = 'gzip';
  const t = performance.now();
  try {
    const r = await fetch(`${TARGET}${path}`, { method: 'POST', headers, body: payload });
    await r.arrayBuffer();
    record(kind, performance.now() - t, r.status, payload.length);
    if (r.status >= 400 && r.status !== 429 && !stats.firstError)
      stats.firstError = `${kind} ${r.status}`;
    return r.status;
  } catch (e) {
    stats.errors++;
    if (!stats.firstError) stats.firstError = `${kind} ${e.cause?.code ?? e.message}`;
    return 0;
  }
}

// ---- visitors ----------------------------------------------------------------------------------------------

let visitorSeq = 0;
/** One visitor: sessions of 1-4 minutes, a batch every 5 s, replay chunks for a share of sessions. */
function startVisitor(projects, signal) {
  const v = ++visitorSeq;
  const rand = rng(v * 7919);
  const project = projects[v % projects.length];
  const ip = visitorIp(v);
  return (async () => {
    await sleep(rand() * BATCH_EVERY_MS); // spread the start
    let s = 0;
    while (!signal.aborted) {
      const session = sessionId(v, ++s);
      const recorded = rand() < REPLAY_SHARE;
      const ends = Date.now() + 60_000 + rand() * 180_000;
      let n = 0;
      while (!signal.aborted && Date.now() < ends) {
        // Like the SDK: events first, so the server knows the session before its first recording chunk.
        const batch = eventBatch({ visitor: v, session, n, rand });
        await send('events', '/v1/e', project.publicKey, ip, batch, false);
        if (recorded) {
          const body =
            n === 0
              ? replayFirstChunk({ visitor: v, session, rand })
              : replayChunk({ visitor: v, session, seq: n, rand });
          // The SDK retries a 404 (events not stored yet) once they are; one retry after a second here.
          if ((await send('replay', '/v1/r', project.publicKey, ip, body, true)) === 404) {
            await sleep(1000);
            await send('replay', '/v1/r', project.publicKey, ip, body, true);
          }
        }
        n++;
        await sleep(BATCH_EVERY_MS * (0.8 + rand() * 0.4));
      }
    }
  })();
}

/** An admin using the dashboard during the load: a read every 500 ms. */
function startReader(projects, signal) {
  return (async () => {
    let k = 0;
    while (!signal.aborted) {
      const p = projects[k % projects.length];
      const range = `projectId=${p.id}&from=${Date.now() - 3_600_000}&to=${Date.now() + 60_000}`;
      const paths = [
        `/api/sessions?${range}&limit=50`,
        `/api/analytics/overview?${range}`,
        `/api/analytics/routes?${range}`,
      ];
      const t = performance.now();
      try {
        const r = await fetch(`${DIRECT}${paths[k % paths.length]}`, { headers: { cookie } });
        await r.arrayBuffer();
        record('read', performance.now() - t, r.status, 0);
      } catch {
        stats.errors++;
      }
      k++;
      await sleep(500);
    }
  })();
}

// ---- main --------------------------------------------------------------------------------------------------

const summarize = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return {
    n: s.length,
    p50: +pct(s, 50).toFixed(1),
    p95: +pct(s, 95).toFixed(1),
    p99: +pct(s, 99).toFixed(1),
  };
};

function save(results) {
  writeFileSync(
    OUT,
    JSON.stringify(
      {
        network: NETWORK,
        projects: PROJECTS,
        replayShare: REPLAY_SHARE,
        limits: { cpus: env.REEL_CPUS, mem: env.REEL_MEM },
        steps: results,
      },
      null,
      2,
    ),
  );
}

async function main() {
  log(
    `network=${NETWORK} projects=${PROJECTS} replayShare=${REPLAY_SHARE} steps=${env.STEPS || 'default'}`,
  );
  await waitFor(`${DIRECT}/health`, 'replay');
  await setupProxy();
  // Resolve once: every new connection would otherwise do a DNS lookup on Node's 4-thread pool, and with
  // thousands of visitors that queue, not the app, becomes the latency we measure.
  const ip = async (url) => {
    const u = new URL(url);
    u.hostname = (await lookup(u.hostname, { family: 4 })).address;
    return u.origin;
  };
  TARGET = await ip(TARGET);
  DIRECT = await ip(DIRECT);
  await api('POST', '/api/auth/login', { password: PASSWORD });
  const projects = [];
  for (let i = 0; i < PROJECTS; i++)
    projects.push(await api('POST', '/api/projects', { name: `Stress ${i + 1}` }));

  const lag = monitorEventLoopDelay({ resolution: 10 });
  lag.enable();
  const results = [];
  const running = [];
  const readerCtl = new AbortController();
  startReader(projects, readerCtl.signal);
  for (const step of STEPS) {
    while (running.length < step.visitors) {
      const ctl = new AbortController();
      running.push({ ctl, done: startVisitor(projects, ctl.signal) });
    }
    while (running.length > step.visitors) running.pop().ctl.abort();
    stats = newStats();
    lag.reset();
    const started = Date.now();
    log(`step: ${step.visitors} visitors for ${step.seconds}s`);
    await sleep(step.seconds * 1000);
    const seconds = (Date.now() - started) / 1000;
    // Freeze this step's numbers before anything else awaits: visitors keep sending meanwhile.
    const step_ = stats;
    stats = newStats();
    const m = await metrics();
    const requests = step_.lat.events.length + step_.lat.replay.length;
    const r = {
      visitors: step.visitors,
      startedAt: started,
      endedAt: Date.now(),
      seconds: +seconds.toFixed(1),
      ingestPerSecond: +(requests / seconds).toFixed(1),
      eventsMs: summarize(step_.lat.events),
      replayMs: summarize(step_.lat.replay),
      dashboardReadMs: summarize(step_.lat.read),
      statuses: step_.status,
      networkErrors: step_.errors,
      firstError: step_.firstError,
      uploadKBps: +(step_.bytesSent / 1024 / seconds).toFixed(1),
      metrics: m,
      // Above ~100 ms the load generator itself is the bottleneck and the latencies above are too high.
      loadgenLagP99Ms: +(lag.percentile(99) / 1e6).toFixed(1),
    };
    results.push(r);
    save(results);
    log(
      `  ${r.ingestPerSecond} req/s, events p50/p95 ${r.eventsMs.p50}/${r.eventsMs.p95} ms, gen lag ${r.loadgenLagP99Ms} ms, replay p95 ${r.replayMs.p95} ms, read p95 ${r.dashboardReadMs.p95} ms,` +
        ` rss ${((m.process_resident_memory_bytes ?? 0) / 1048576).toFixed(0)} MB, errors ${r.networkErrors}${r.firstError ? ` (${r.firstError})` : ''}`,
    );
  }
  for (const v of running) v.ctl.abort();
  readerCtl.abort();

  save(results);
  log(`wrote ${OUT}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
