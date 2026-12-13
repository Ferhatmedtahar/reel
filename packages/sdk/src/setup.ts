import { existsSync, mkdirSync, readFileSync, writeFileSync, createReadStream } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';

/**
 * Setup wizard. Served by the Replay server as /setup.js and run in the site's folder:
 *   curl -fsSL https://analytics.example.com/setup.js | node - --key pk_... --host https://analytics.example.com
 * It finds the framework, adds the one script tag (and the env lines where the framework has them), shows the
 * changes and asks first. It never guesses: a file it cannot read the usual way is left alone and the exact
 * snippet is printed instead. No dependencies, Node 18+.
 */

/** A read-only view of the project, so the planning is tested without a disk. */
export interface Files {
  exists(path: string): boolean;
  read(path: string): string | null;
}

export interface Edit {
  path: string;
  before: string | null;
  after: string;
}

export interface Plan {
  framework: string;
  edits: Edit[];
  /** Already set up, nothing to do. */
  done?: boolean;
  /** Set when the files could not be edited safely: what to paste by hand. */
  manual?: string;
}

export type FrameworkId =
  | 'next-app'
  | 'next-pages'
  | 'nuxt'
  | 'sveltekit'
  | 'angular'
  | 'vite'
  | 'html'
  | 'unknown';

const LABEL: Record<FrameworkId, string> = {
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

function dependencies(files: Files): Record<string, string> {
  try {
    const pkg = JSON.parse(files.read('package.json') ?? '{}') as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    return { ...pkg.dependencies, ...pkg.devDependencies };
  } catch {
    return {};
  }
}

export function detect(files: Files): FrameworkId {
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
function insertBefore(source: string, closing: RegExp, text: string): string | null {
  let at = -1;
  for (const m of source.matchAll(new RegExp(closing.source, 'gi'))) at = m.index ?? -1;
  if (at < 0) return null;
  const lineStart = source.lastIndexOf('\n', at - 1) + 1;
  const indent = /^[ \t]*/.exec(source.slice(lineStart, at))?.[0] ?? '';
  const onItsOwnLine = source.slice(lineStart, at).trim() === '';
  return onItsOwnLine
    ? `${source.slice(0, lineStart)}${indent}  ${text}\n${source.slice(lineStart)}`
    : `${source.slice(0, at)}${text}${source.slice(at)}`;
}

/** Adds or updates NAME=value lines, leaving everything else in the file as it is. */
function withEnv(files: Files, path: string, vars: Record<string, string>): Edit | null {
  const before = files.read(path);
  let text = before ?? '';
  for (const [name, value] of Object.entries(vars)) {
    const line = new RegExp(`^${name}=.*$`, 'm');
    if (line.test(text)) text = text.replace(line, `${name}=${value}`);
    else text = `${text}${text === '' || text.endsWith('\n') ? '' : '\n'}${name}=${value}\n`;
  }
  return text === before ? null : { path, before, after: text };
}

const clean = (host: string) => host.replace(/\/+$/, '');
const tag = (src: string, key: string) =>
  `<script src="${src}/sdk.js" data-key="${key}" defer></script>`;

/** Edits an HTML file: the script goes before </head> (or </body>). */
function htmlEdit(files: Files, path: string, script: string): Edit | 'done' | null {
  const before = files.read(path);
  if (before === null) return null;
  if (before.includes('/sdk.js') && before.includes('data-key')) return 'done';
  const after =
    insertBefore(before, /<\/head>/, script) ?? insertBefore(before, /<\/body>/, script);
  return after === null ? null : { path, before, after };
}

export function plan(files: Files, host: string, key: string, only?: FrameworkId): Plan {
  const id = only ?? detect(files);
  const framework = LABEL[id];
  const h = clean(host);
  const manualTag = tag(h, key);
  const edits: Edit[] = [];
  const manual = (text: string): Plan => ({ framework, edits: [], manual: text });
  const finish = (): Plan =>
    edits.length === 0 ? { framework, edits, done: true } : { framework, edits };

  if (id === 'next-app') {
    const path = NEXT_LAYOUTS.find((p) => files.exists(p))!;
    const before = files.read(path) ?? '';
    if (before.includes('REPLAY_HOST') || before.includes('/sdk.js'))
      return { framework, edits, done: true };
    const scriptLine =
      '<Script src={`${process.env.NEXT_PUBLIC_REPLAY_HOST}/sdk.js`} data-key={process.env.NEXT_PUBLIC_REPLAY_KEY} strategy="afterInteractive" />';
    const body = insertBefore(before, /<\/body>/, scriptLine);
    const directive = /^(\s*['"]use (?:client|server)['"];?\s*\n)/.exec(before)?.[1] ?? '';
    const withImport =
      body === null
        ? null
        : `${directive}import Script from 'next/script';\n${body.slice(directive.length)}`;
    if (withImport === null) {
      return manual(
        `Add this inside <body> in ${path}, and import Script from 'next/script':\n  ${scriptLine}`,
      );
    }
    edits.push({ path, before, after: withImport });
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
        ? { key: 'VITE_REPLAY_KEY', host: 'VITE_REPLAY_HOST' }
        : { key: 'PUBLIC_REPLAY_KEY', host: 'PUBLIC_REPLAY_HOST' };
    const html = htmlEdit(files, path, script);
    if (html === 'done') return { framework, edits, done: true };
    if (html === null) return manual(`Add this inside <head> in ${path}:\n  ${manualTag}`);
    edits.push(html);
    const env = withEnv(files, '.env', { [names.key]: key, [names.host]: h });
    if (env) edits.push(env);
    return finish();
  }

  if (id === 'angular' || id === 'html') {
    const path = id === 'angular' ? 'src/index.html' : 'index.html';
    const html = htmlEdit(files, path, manualTag);
    if (html === 'done') return { framework, edits, done: true };
    if (html === null) return manual(`Add this inside <head> in ${path}:\n  ${manualTag}`);
    edits.push(html);
    return finish();
  }

  if (id === 'nuxt') {
    const path = files.exists('app') ? 'app/plugins/replay.client.ts' : 'plugins/replay.client.ts';
    if (files.exists(path)) return { framework, edits, done: true };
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

  if (id === 'next-pages') {
    return manual(
      `Pages Router is not edited automatically. Add this to pages/_app (inside the returned JSX):\n` +
        `  import Script from 'next/script';\n` +
        `  <Script src="${h}/sdk.js" data-key="${key}" strategy="afterInteractive" />`,
    );
  }

  return manual(
    `No supported project found here. Add this inside <head> of your page:\n  ${manualTag}`,
  );
}

// ---- command line ----------------------------------------------------------------------------------------------

interface Args {
  key: string;
  host: string;
  dir: string;
  yes: boolean;
  dry: boolean;
}

export function parseArgs(argv: string[]): Args | string {
  const get = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const key = get('key') ?? '';
  const host = get('host') ?? '';
  if (key.startsWith('sk_')) {
    return 'That is a secret key (sk_...). Use the public key (pk_...): the secret key must never be in a website.';
  }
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
    dir: resolve(get('dir') ?? process.cwd()),
    yes: argv.includes('--yes'),
    dry: argv.includes('--dry-run'),
  };
}

const diskFiles = (dir: string): Files => ({
  exists: (p) => existsSync(join(dir, p)),
  read: (p) => (existsSync(join(dir, p)) ? readFileSync(join(dir, p), 'utf8') : null),
});

/** Lines that are new in `after`, for the preview. */
export function addedLines(before: string | null, after: string): string[] {
  const old = new Set((before ?? '').split('\n'));
  return after.split('\n').filter((l) => l.trim() !== '' && !old.has(l));
}

function insideGit(dir: string): boolean {
  for (let d = dir; ; d = dirname(d)) {
    if (existsSync(join(d, '.git'))) return true;
    if (dirname(d) === d) return false;
  }
}

async function confirm(question: string): Promise<boolean> {
  const input = process.stdin.isTTY ? process.stdin : tryTty();
  if (!input) return false;
  const rl = createInterface({ input, output: process.stdout });
  try {
    return /^y(es)?$/i.test((await rl.question(question)).trim());
  } finally {
    rl.close();
  }
}

/** When the script is piped in (curl | node -), stdin is the script, so questions are read from the terminal. */
function tryTty(): NodeJS.ReadableStream | null {
  try {
    return createReadStream('/dev/tty');
  } catch {
    return null;
  }
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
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
    const full = join(args.dir, e.path);
    if (backup && e.before !== null) writeFileSync(`${full}.replay-backup`, e.before);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, e.after);
  }
  console.log(
    `\nDone. Restart your dev server, open your site, and watch the dashboard: it shows "Receiving events" when the first visit arrives.${backup ? '\nOriginals were saved as *.replay-backup.' : '\nReview the changes with: git diff'}\n`,
  );
  return 0;
}

if (!process.env.VITEST && !process.env.REPLAY_SETUP_NO_MAIN) {
  void main().then((code) => process.exit(code));
}
