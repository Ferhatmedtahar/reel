import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Session } from 'node:inspector/promises';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import type { CreatedProject } from '@app/shared';
import { describe, expect, it } from 'vite-plus/test';
import { RateLimiter } from '../common/rate-limiter.ts';
import { override } from '../core/index.ts';
import { IngestLimits } from '../modules/ingest/ingest.guard.ts';
import { json, makeHarness } from './harness.ts';

/**
 * Ingest load test. Skipped in the normal run; start it with
 *   LOAD_TEST=1 npx vp test run apps/server/src/testing/load.test.ts
 * Tunables: LOAD_DB_DIR (keep the database), LOAD_PROFILE=1 (CPU profile), LOAD_BATCHES (default 5000), LOAD_CONCURRENCY (default 50), LOAD_EVENTS (events per batch, default 20).
 *
 * It drives the real app on a real SQLite file through `app.request` (no sockets, so it measures the server,
 * not the network). Rate limits are lifted so it measures the write path. While it runs, a dashboard read
 * runs every 100 ms to show what an admin would feel during the load.
 */
const RUN = process.env.LOAD_TEST === '1';
const BATCHES = Number(process.env.LOAD_BATCHES ?? 5000);
const CONCURRENCY = Number(process.env.LOAD_CONCURRENCY ?? 50);
const EVENTS = Number(process.env.LOAD_EVENTS ?? 20);
const SESSIONS = 500;

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

const pct = (sorted: number[], p: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;

describe.skipIf(!RUN)('ingest load', () => {
  it(
    'sustains the target load',
    async () => {
      // A private directory: a fixed filename in tmpdir() can be hijacked with a planted symlink.
      const outDir = mkdtempSync(join(tmpdir(), 'replay-load-'));
      const h = makeHarness({
        // LOAD_DB_DIR keeps the loaded database for inspection (EXPLAIN QUERY PLAN, sqlite3 shell).
        ...(process.env.LOAD_DB_DIR ? { dataDir: process.env.LOAD_DB_DIR } : {}),
        overrides: [
          override(IngestLimits, {
            perIp: new RateLimiter(1e9, 60_000),
            perKey: new RateLimiter(1e9, 60_000),
          }),
        ],
      });
      await h.login();
      const project = await json<CreatedProject>(await h.post('/api/projects', { name: 'Load' }));

      let seq = 0;
      const body = (i: number) => {
        const s = i % SESSIONS;
        const now = Date.now();
        return JSON.stringify({
          batch_id: `load-batch-${String(i).padStart(8, '0')}`,
          sent_at: now,
          sdk: { name: 'load', version: '0' },
          session_id: `load-session-${s}`,
          anon_id: `load-anon-${s}`,
          user_id: s % 3 === 0 ? `user-${s}` : null,
          events: Array.from({ length: EVENTS }, (_, k) => {
            const kind = k % 10;
            const type =
              kind === 0 ? 'pageview' : kind < 7 ? 'click' : kind < 9 ? 'request' : 'custom';
            return {
              id: `load-evt-${++seq}`,
              type,
              ts: now - (EVENTS - k) * 50,
              url: `https://shop.test/products/${(i + k) % 40}`,
              props:
                type === 'request'
                  ? {
                      method: 'GET',
                      target: `https://shop.test/api/items/${k}`,
                      status: k % 17 === 0 ? 500 : 200,
                      duration_ms: 30 + k,
                    }
                  : type === 'click'
                    ? { selector: `button#b${k}`, x: k * 10, y: k * 5, text: 'Add' }
                    : {},
            };
          }),
        });
      };

      const send = (i: number) =>
        Promise.resolve(
          h.app.request('/v1/e', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-project-key': project.publicKey,
              'user-agent': UA,
            },
            body: body(i),
          }),
        );

      const lag = monitorEventLoopDelay({ resolution: 10 });
      lag.enable();
      const latencies: number[] = [];
      const statuses = new Map<number, number>();
      const reads: number[] = [];
      let done = false;
      let firstError = '';

      const range = `projectId=${project.id}&from=${Date.now() - 3_600_000}&to=${Date.now() + 3_600_000}`;
      const READS = {
        sessions: `/api/sessions?${range}&limit=50`,
        overview: `/api/analytics/overview?${range}`,
        routes: `/api/analytics/routes?${range}`,
      };
      const reader = (async () => {
        let k = 0;
        const paths = Object.values(READS);
        while (!done) {
          const t = performance.now();
          const res = await h.get(paths[k++ % paths.length]!);
          if (!res.ok) throw new Error(`dashboard read failed: ${res.status}`);
          reads.push(performance.now() - t);
          await new Promise((r) => setTimeout(r, 100));
        }
      })();

      // LOAD_PROFILE=1 writes a CPU profile of the load phase (open it in Chrome DevTools > Performance).
      const profiler = process.env.LOAD_PROFILE === '1' ? new Session() : null;
      if (profiler) {
        profiler.connect();
        await profiler.post('Profiler.enable');
        await profiler.post('Profiler.start');
      }

      let next = 0;
      const started = performance.now();
      await Promise.all(
        Array.from({ length: CONCURRENCY }, async () => {
          while (next < BATCHES) {
            // Real requests arrive as I/O events, so the loop reaches timers and other requests between them.
            // Without this yield everything runs as microtasks and the dashboard reader never gets a turn.
            const i = next++;
            await new Promise((r) => setImmediate(r));
            const t = performance.now();
            const res = await send(i);
            latencies.push(performance.now() - t);
            statuses.set(res.status, (statuses.get(res.status) ?? 0) + 1);
            if (res.status !== 202 && !firstError) firstError = await res.text();
          }
        }),
      );
      const seconds = (performance.now() - started) / 1000;
      done = true;
      await reader;
      if (profiler) {
        const { profile } = await profiler.post('Profiler.stop');
        const file = join(outDir, 'replay-load.cpuprofile');
        writeFileSync(file, JSON.stringify(profile));
        process.stderr.write(`cpu profile: ${file}\n`);
        profiler.disconnect();
      }
      lag.disable();

      // What an admin waits for once the data is in: each analytics read, median of 5, on the loaded database.
      const afterLoadMs: Record<string, number> = {};
      for (const [name, path] of Object.entries(READS)) {
        const times: number[] = [];
        for (let r = 0; r < 5; r++) {
          const t = performance.now();
          await h.get(path);
          times.push(performance.now() - t);
        }
        afterLoadMs[name] = +times.sort((a, b) => a - b)[2]!.toFixed(1);
      }

      latencies.sort((a, b) => a - b);
      reads.sort((a, b) => a - b);
      const report = {
        batches: BATCHES,
        eventsPerBatch: EVENTS,
        concurrency: CONCURRENCY,
        seconds: +seconds.toFixed(2),
        batchesPerSecond: Math.round(BATCHES / seconds),
        eventsPerSecond: Math.round((BATCHES * EVENTS) / seconds),
        statuses: Object.fromEntries(statuses),
        ingestMs: {
          p50: +pct(latencies, 50).toFixed(1),
          p95: +pct(latencies, 95).toFixed(1),
          p99: +pct(latencies, 99).toFixed(1),
          max: +(latencies.at(-1) ?? 0).toFixed(1),
        },
        dashboardReadMs: {
          n: reads.length,
          p50: +pct(reads, 50).toFixed(1),
          p95: +pct(reads, 95).toFixed(1),
          max: +(reads.at(-1) ?? 0).toFixed(1),
        },
        dashboardAfterLoadMs: afterLoadMs,
        eventLoopLagMs: {
          p99: +(lag.percentile(99) / 1e6).toFixed(1),
          max: +(lag.max / 1e6).toFixed(1),
        },
      };
      // The test runner hides output from passing tests, so the report goes to a file as well.
      const out = process.env.LOAD_REPORT ?? join(outDir, 'replay-load-report.json');
      writeFileSync(out, JSON.stringify({ ...report, firstError }, null, 2));
      process.stderr.write(`load report: ${out}\n`);
      await h.close();

      expect(statuses.get(202)).toBe(BATCHES);
    },
    10 * 60_000,
  );
});
