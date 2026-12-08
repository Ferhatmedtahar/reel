// Fails the build when a bundle is over budget (brief section 5: core under 10 KB gzipped; section 15: the
// lazily loaded recorder under 60 KB gzipped).
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const budgets = [
  ['dist/sdk.iife.js', 10 * 1024],
  ['dist/index.js', 10 * 1024],
  ['dist/replay.iife.js', 60 * 1024],
];
let failed = false;
for (const [file, budget] of budgets) {
  const gz = gzipSync(readFileSync(new URL(`../${file}`, import.meta.url))).byteLength;
  const ok = gz <= budget;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${file}: ${gz} B gzipped (budget ${budget} B)`);
  if (!ok) failed = true;
}
if (failed) process.exit(1);
