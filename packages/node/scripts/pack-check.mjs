// Proves the package works the way a customer gets it: packed into a tarball, installed into an empty
// project outside this repo, and used against a real HTTP server. No network beyond localhost.
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const pkgDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'node-sdk-pack-'));
const run = (cmd, args, cwd, env = {}) =>
  execFileSync(cmd, args, { cwd, encoding: 'utf8', env: { ...process.env, ...env } });

try {
  const out = join(work, 'out');
  mkdirSync(out);
  // pnpm pack runs `prepack` (the build) and applies publishConfig.exports, like publishing would.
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

  const received = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      received.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(body) });
      res.writeHead(202, { 'content-type': 'application/json' });
      res.end('{}');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const host = `http://127.0.0.1:${server.address().port}`;

  writeFileSync(
    join(app, 'check.mjs'),
    `
import { init, captureException, log, flush, wrap } from '@app/node';
import { register, onRequestError } from '@app/node/next';
if (typeof register !== 'function' || typeof onRequestError !== 'function') throw new Error('next entry is broken');
init({ host: ${JSON.stringify(host)}, secretKey: 'sk_pack_check', environment: 'check' });
log('info', 'hello from the packed sdk');
captureException(new Error('boom'));
const handler = wrap(async () => new Response('ok'));
await handler(new Request('http://x.test/a', { headers: { traceparent: '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01' } }));
if (!(await flush(3000))) throw new Error('flush failed');
`,
  );
  // Async on purpose: a blocking child would also block the receiver above, which lives in this process.
  await promisify(execFile)('node', ['check.mjs'], { cwd: app });
  server.close();

  const all = JSON.stringify(received);
  const problems = [];
  if (received.length === 0) problems.push('the server received nothing');
  if (received.some((r) => r.url !== '/v1/server')) problems.push('wrong path');
  if (received.some((r) => r.auth !== 'Bearer sk_pack_check')) problems.push('wrong auth header');
  if (!all.includes('hello from the packed sdk')) problems.push('log not delivered');
  if (!all.includes('boom')) problems.push('error not delivered');
  if (!all.includes('0af7651916cd43dd8448eb211c80319c')) problems.push('trace id not linked');
  if (problems.length) throw new Error(problems.join('; '));
  console.log(
    `pack check ok: ${tarball}, ${listing.length} files, ${received.length} request(s) delivered`,
  );
} finally {
  rmSync(work, { recursive: true, force: true });
}
