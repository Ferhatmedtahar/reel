// Proves the package works the way a customer gets it: packed into a tarball, installed into an empty
// project outside this repo, and every entry point resolves. Also checks the two things a bundler needs:
// `'use client'` on the Next.js entry, and the env names written out in full so Next can inline them.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const pkgDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'web-sdk-pack-'));
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: 'utf8' });

try {
  const out = join(work, 'out');
  mkdirSync(out);
  run('pnpm', ['pack', '--pack-destination', out], pkgDir);
  const tarball = readdirSync(out).find((f) => f.endsWith('.tgz'));
  if (!tarball) throw new Error('no tarball was produced');

  const listing = run('tar', ['-tzf', join(out, tarball)], work)
    .split('\n')
    .filter(Boolean);
  const leaked = listing.filter((f) => !/^package\/(dist\/|package\.json$|README\.md$)/.test(f));
  if (leaked.length) throw new Error(`tarball has files it should not: ${leaked.join(', ')}`);

  const app = join(work, 'app');
  mkdirSync(app);
  writeFileSync(
    join(app, 'package.json'),
    JSON.stringify({ name: 'consumer', private: true, type: 'module' }),
  );
  run('npm', ['install', '--no-audit', '--no-fund', join(out, tarball)], app);

  const problems = [];
  const dist = join(app, 'node_modules', '@app', 'web', 'dist');
  const nextEntry = readFileSync(join(dist, 'next.js'), 'utf8');
  if (!/^["']use client["']/.test(nextEntry)) problems.push("next entry lost 'use client'");
  const code = readdirSync(dist)
    .filter((f) => f.endsWith('.js'))
    .map((f) => readFileSync(join(dist, f), 'utf8'))
    .join('\n');
  for (const name of ['KEY', 'HOST', 'SAMPLE']) {
    if (!code.includes(`process.env.NEXT_PUBLIC_REPLAY_${name}`)) {
      problems.push(`NEXT_PUBLIC_REPLAY_${name} is not written out in full`);
    }
  }
  if (!listing.some((f) => /dist\/index\.d\.ts$/.test(f))) problems.push('no type declarations');

  writeFileSync(
    join(app, 'check.mjs'),
    `
const core = await import('@app/web');
const auto = await import('@app/web/auto');
const next = await import('@app/web/next');
for (const fn of ['init', 'track', 'identify', 'captureException', 'flush', 'optOut'])
  if (typeof core[fn] !== 'function' || typeof auto[fn] !== 'function') throw new Error('missing ' + fn);
if (typeof next.Replay !== 'function' || next.Replay() !== null) throw new Error('Replay is broken');
// On the server there is no window, so starting from the environment must do nothing and not throw.
`,
  );
  run('node', ['check.mjs'], app);

  if (problems.length) throw new Error(problems.join('; '));
  console.log(`pack check ok: ${tarball}, ${listing.length} files`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
