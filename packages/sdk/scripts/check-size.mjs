// Fails the build when a bundle is over budget (brief section 5: core under 10 KB gzipped; section 15: the
// lazily loaded recorder under 60 KB gzipped).
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const budgets = [
  ['dist/sdk.iife.js', 10 * 1024],
  ['dist/index.js', 10 * 1024],
  ['dist/replay.iife.js', 60 * 1024],
];

/** An ES module entry is split into shared chunks: count the entry plus every chunk it imports statically. */
function bundle(file) {
  const seen = new Set();
  const parts = [];
  const visit = (name) => {
    if (seen.has(name)) return;
    seen.add(name);
    const code = readFileSync(new URL(`../dist/${name}`, import.meta.url), 'utf8');
    parts.push(code);
    // `from"./x.js"` and `import"./x.js"` are static; `import("./x.js")` (lazy, the recorder) is not.
    for (const m of code.matchAll(/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g)) visit(m[1]);
  };
  visit(file.replace('dist/', ''));
  return Buffer.from(parts.join('\n'));
}

let failed = false;
for (const [file, budget] of budgets) {
  const gz = gzipSync(
    file.endsWith('.iife.js') ? readFileSync(new URL(`../${file}`, import.meta.url)) : bundle(file),
  ).byteLength;
  const ok = gz <= budget;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${file}: ${gz} B gzipped (budget ${budget} B)`);
  if (!ok) failed = true;
}
if (failed) process.exit(1);
