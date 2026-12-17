Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
let node_fs = require('node:fs');
let node_path = require('node:path');
let node_readline_promises = require('node:readline/promises');

// src/setup.ts
const LABEL = {
  'next-app': 'Next.js (App Router)',
  'next-pages': 'Next.js (Pages Router)',
  nuxt: 'Nuxt',
  sveltekit: 'SvelteKit',
  angular: 'Angular',
  vite: 'Vite (React, Vue, Svelte or plain)',
  html: 'Plain HTML',
  unknown: 'an unknown setup',
};
const NEXT_LAYOUTS = [
  'app/layout.tsx',
  'app/layout.jsx',
  'app/layout.js',
  'src/app/layout.tsx',
  'src/app/layout.jsx',
  'src/app/layout.js',
];
function dependencies(files) {
  try {
    const pkg = JSON.parse(files.read('package.json') ?? '{}');
    return {
      ...pkg.dependencies,
      ...pkg.devDependencies,
    };
  } catch {
    return {};
  }
}
function detect(files) {
  const deps = dependencies(files);
  if (deps.next) return NEXT_LAYOUTS.some((p) => files.exists(p)) ? 'next-app' : 'next-pages';
  if (deps.nuxt) return 'nuxt';
  if (deps['@sveltejs/kit']) return 'sveltekit';
  if (deps['@angular/core'] || files.exists('angular.json')) return 'angular';
  if (deps.vite && files.exists('index.html')) return 'vite';
  if (files.exists('index.html')) return 'html';
  return 'unknown';
}
/** Puts `text` on its own line before the last `closing` tag, indented one level deeper than that tag. */
function insertBefore(source, closing, text) {
  let at = -1;
  for (const m of source.matchAll(new RegExp(closing.source, 'gi'))) at = m.index ?? -1;
  if (at < 0) return null;
  const lineStart = source.lastIndexOf('\n', at - 1) + 1;
  const indent = /^[ \t]*/.exec(source.slice(lineStart, at))?.[0] ?? '';
  return source.slice(lineStart, at).trim() === ''
    ? `${source.slice(0, lineStart)}${indent}  ${text}\n${source.slice(lineStart)}`
    : `${source.slice(0, at)}${text}${source.slice(at)}`;
}
/** Adds or updates NAME=value lines, leaving everything else in the file as it is. */
function withEnv(files, path, vars) {
  const before = files.read(path);
  let text = before ?? '';
  for (const [name, value] of Object.entries(vars)) {
    const line = new RegExp(`^${name}=.*$`, 'm');
    if (line.test(text)) text = text.replace(line, `${name}=${value}`);
    else text = `${text}${text === '' || text.endsWith('\n') ? '' : '\n'}${name}=${value}\n`;
  }
  return text === before
    ? null
    : {
        path,
        before,
        after: text,
      };
}
const clean = (host) => host.replace(/\/+$/, '');
const tag = (src, key) => `<script src="${src}/sdk.js" data-key="${key}" defer><\/script>`;
/** Edits an HTML file: the script goes before </head> (or </body>). */
function htmlEdit(files, path, script) {
  const before = files.read(path);
  if (before === null) return null;
  if (before.includes('/sdk.js') && before.includes('data-key')) return 'done';
  const after =
    insertBefore(before, /<\/head>/, script) ?? insertBefore(before, /<\/body>/, script);
  return after === null
    ? null
    : {
        path,
        before,
        after,
      };
}
function plan(files, host, key, only) {
  const id = only ?? detect(files);
  const framework = LABEL[id];
  const h = clean(host);
  const manualTag = tag(h, key);
  const edits = [];
  const manual = (text) => ({
    framework,
    edits: [],
    manual: text,
  });
  const finish = () =>
    edits.length === 0
      ? {
          framework,
          edits,
          done: true,
        }
      : {
          framework,
          edits,
        };
  if (id === 'next-app') {
    const path = NEXT_LAYOUTS.find((p) => files.exists(p));
    const before = files.read(path) ?? '';
    if (before.includes('REPLAY_HOST') || before.includes('/sdk.js'))
      return {
        framework,
        edits,
        done: true,
      };
    const scriptLine =
      '<Script src={`${process.env.NEXT_PUBLIC_REPLAY_HOST}/sdk.js`} data-key={process.env.NEXT_PUBLIC_REPLAY_KEY} strategy="afterInteractive" />';
    const body = insertBefore(before, /<\/body>/, scriptLine);
    const directive = /^(\s*['"]use (?:client|server)['"];?\s*\n)/.exec(before)?.[1] ?? '';
    const withImport =
      body === null
        ? null
        : `${directive}import Script from 'next/script';\n${body.slice(directive.length)}`;
    if (withImport === null)
      return manual(
        `Add this inside <body> in ${path}, and import Script from 'next/script':\n  ${scriptLine}`,
      );
    edits.push({
      path,
      before,
      after: withImport,
    });
    const env = withEnv(files, '.env.local', {
      NEXT_PUBLIC_REPLAY_KEY: key,
      NEXT_PUBLIC_REPLAY_HOST: h,
    });
    if (env) edits.push(env);
    return finish();
  }
  if (id === 'vite' || id === 'sveltekit') {
    const path = id === 'vite' ? 'index.html' : 'src/app.html';
    const script =
      id === 'vite'
        ? tag('%VITE_REPLAY_HOST%', '%VITE_REPLAY_KEY%')
        : tag('%sveltekit.env.PUBLIC_REPLAY_HOST%', '%sveltekit.env.PUBLIC_REPLAY_KEY%');
    const names =
      id === 'vite'
        ? {
            key: 'VITE_REPLAY_KEY',
            host: 'VITE_REPLAY_HOST',
          }
        : {
            key: 'PUBLIC_REPLAY_KEY',
            host: 'PUBLIC_REPLAY_HOST',
          };
    const html = htmlEdit(files, path, script);
    if (html === 'done')
      return {
        framework,
        edits,
        done: true,
      };
    if (html === null) return manual(`Add this inside <head> in ${path}:\n  ${manualTag}`);
    edits.push(html);
    const env = withEnv(files, '.env', {
      [names.key]: key,
      [names.host]: h,
    });
    if (env) edits.push(env);
    return finish();
  }
  if (id === 'angular' || id === 'html') {
    const path = id === 'angular' ? 'src/index.html' : 'index.html';
    const html = htmlEdit(files, path, manualTag);
    if (html === 'done')
      return {
        framework,
        edits,
        done: true,
      };
    if (html === null) return manual(`Add this inside <head> in ${path}:\n  ${manualTag}`);
    edits.push(html);
    return finish();
  }
  if (id === 'nuxt') {
    const path = files.exists('app') ? 'app/plugins/replay.client.ts' : 'plugins/replay.client.ts';
    if (files.exists(path))
      return {
        framework,
        edits,
        done: true,
      };
    edits.push({
      path,
      before: null,
      after: `// Starts Replay in the browser only. Added by the Replay setup command.
export default defineNuxtPlugin(() => {
  const script = document.createElement('script');
  script.src = ${JSON.stringify(`${h}/sdk.js`)};
  script.dataset.key = ${JSON.stringify(key)};
  script.defer = true;
  document.head.appendChild(script);
});
`,
    });
    return finish();
  }
  if (id === 'next-pages')
    return manual(`Pages Router is not edited automatically. Add this to pages/_app (inside the returned JSX):
  import Script from 'next/script';
  <Script src="${h}/sdk.js" data-key="${key}" strategy="afterInteractive" />`);
  return manual(
    `No supported project found here. Add this inside <head> of your page:\n  ${manualTag}`,
  );
}
function parseArgs(argv) {
  const get = (name) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : void 0;
  };
  const key = get('key') ?? '';
  const host = get('host') ?? '';
  if (key.startsWith('sk_'))
    return 'That is a secret key (sk_...). Use the public key (pk_...): the secret key must never be in a website.';
  if (!key.startsWith('pk_')) return 'Pass your public key: --key pk_...';
  try {
    const u = new URL(host);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('protocol');
  } catch {
    return 'Pass your Replay address: --host https://analytics.example.com';
  }
  return {
    key,
    host,
    dir: (0, node_path.resolve)(get('dir') ?? process.cwd()),
    yes: argv.includes('--yes'),
    dry: argv.includes('--dry-run'),
  };
}
const diskFiles = (dir) => ({
  exists: (p) => (0, node_fs.existsSync)((0, node_path.join)(dir, p)),
  read: (p) =>
    (0, node_fs.existsSync)((0, node_path.join)(dir, p))
      ? (0, node_fs.readFileSync)((0, node_path.join)(dir, p), 'utf8')
      : null,
});
/** Lines that are new in `after`, for the preview. */
function addedLines(before, after) {
  const old = new Set((before ?? '').split('\n'));
  return after.split('\n').filter((l) => l.trim() !== '' && !old.has(l));
}
function insideGit(dir) {
  for (let d = dir; ; d = (0, node_path.dirname)(d)) {
    if ((0, node_fs.existsSync)((0, node_path.join)(d, '.git'))) return true;
    if ((0, node_path.dirname)(d) === d) return false;
  }
}
async function confirm(question) {
  const input = process.stdin.isTTY ? process.stdin : tryTty();
  if (!input) return false;
  const rl = (0, node_readline_promises.createInterface)({
    input,
    output: process.stdout,
  });
  try {
    return /^y(es)?$/i.test((await rl.question(question)).trim());
  } finally {
    rl.close();
  }
}
/** When the script is piped in (curl | node -), stdin is the script, so questions are read from the terminal. */
function tryTty() {
  try {
    return (0, node_fs.createReadStream)('/dev/tty');
  } catch {
    return null;
  }
}
async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (typeof args === 'string') {
    console.error(`\n${args}\n`);
    return 1;
  }
  const result = plan(diskFiles(args.dir), args.host, args.key);
  console.log(`\nReplay setup. Found: ${result.framework}`);
  if (result.done) {
    console.log('Already set up. Nothing to change.\n');
    return 0;
  }
  if (result.manual) {
    console.log(`\nI did not change any file.\n${result.manual}\n`);
    return 0;
  }
  for (const e of result.edits) {
    console.log(`\n${e.before === null ? 'create' : 'edit  '} ${e.path}`);
    for (const l of addedLines(e.before, e.after)) console.log(`  + ${l.trim()}`);
  }
  if (args.dry) {
    console.log('\nDry run: nothing was written.\n');
    return 0;
  }
  if (!args.yes && !(await confirm('\nWrite these changes? (y/N) '))) {
    console.log('Nothing was written. Add --yes to skip the question.\n');
    return 0;
  }
  const backup = !insideGit(args.dir);
  for (const e of result.edits) {
    const full = (0, node_path.join)(args.dir, e.path);
    if (backup && e.before !== null) (0, node_fs.writeFileSync)(`${full}.replay-backup`, e.before);
    (0, node_fs.mkdirSync)((0, node_path.dirname)(full), { recursive: true });
    (0, node_fs.writeFileSync)(full, e.after);
  }
  console.log(
    `\nDone. Restart your dev server, open your site, and watch the dashboard: it shows "Receiving events" when the first visit arrives.${backup ? '\nOriginals were saved as *.replay-backup.' : '\nReview the changes with: git diff'}\n`,
  );
  return 0;
}
if (!process.env.VITEST && !process.env.REPLAY_SETUP_NO_MAIN)
  main().then((code) => process.exit(code));

exports.addedLines = addedLines;
exports.detect = detect;
exports.main = main;
exports.parseArgs = parseArgs;
exports.plan = plan;
