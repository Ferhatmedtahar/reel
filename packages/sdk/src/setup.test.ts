import { describe, expect, it } from 'vite-plus/test';
import { addedLines, detect, parseArgs, plan, type Files } from './setup.ts';

const HOST = 'http://localhost:3000/';
const KEY = 'pk_test123';

/** An in-memory project: path -> content. A directory exists when some file lives under it. */
function project(files: Record<string, string>): Files {
  return {
    exists: (p) => p in files || Object.keys(files).some((f) => f.startsWith(`${p}/`)),
    read: (p) => files[p] ?? null,
  };
}
const pkg = (deps: Record<string, string>) => JSON.stringify({ dependencies: deps });

const LAYOUT = `import type { Metadata } from 'next';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
      </body>
    </html>
  );
}
`;
const HTML = `<!doctype html>
<html>
  <head>
    <title>x</title>
  </head>
  <body></body>
</html>
`;

describe('detect', () => {
  it('finds each framework', () => {
    expect(detect(project({ 'package.json': pkg({ next: '15' }), 'app/layout.tsx': LAYOUT }))).toBe(
      'next-app',
    );
    expect(detect(project({ 'package.json': pkg({ next: '15' }), 'pages/_app.tsx': '' }))).toBe(
      'next-pages',
    );
    expect(detect(project({ 'package.json': pkg({ nuxt: '4' }) }))).toBe('nuxt');
    expect(detect(project({ 'package.json': pkg({ '@sveltejs/kit': '2' }) }))).toBe('sveltekit');
    expect(detect(project({ 'package.json': pkg({ '@angular/core': '19' }) }))).toBe('angular');
    expect(
      detect(project({ 'package.json': pkg({ vite: '7', react: '19' }), 'index.html': HTML })),
    ).toBe('vite');
    expect(detect(project({ 'index.html': HTML }))).toBe('html');
    expect(detect(project({}))).toBe('unknown');
  });
});

describe('plan: Next.js App Router', () => {
  const files = project({ 'package.json': pkg({ next: '15' }), 'app/layout.tsx': LAYOUT });

  it('adds the Script component and the env lines, keeping the rest of the layout', () => {
    const p = plan(files, HOST, KEY);
    const layout = p.edits.find((e) => e.path === 'app/layout.tsx')!;
    expect(layout.after).toContain("import Script from 'next/script';");
    expect(layout.after).toContain('NEXT_PUBLIC_REPLAY_HOST');
    expect(layout.after).toContain('{children}');
    expect(layout.after.indexOf('<Script')).toBeLessThan(layout.after.indexOf('</body>'));
    const env = p.edits.find((e) => e.path === '.env.local')!;
    expect(env.after).toBe(
      `NEXT_PUBLIC_REPLAY_KEY=${KEY}\nNEXT_PUBLIC_REPLAY_HOST=http://localhost:3000\n`,
    );
  });

  it('keeps a "use client" directive first', () => {
    const p = plan(
      project({
        'package.json': pkg({ next: '15' }),
        'src/app/layout.tsx': `'use client';\n${LAYOUT}`,
      }),
      HOST,
      KEY,
    );
    expect(p.edits[0]!.after.startsWith("'use client';\nimport Script")).toBe(true);
  });

  it('is idempotent: a second run finds it already done', () => {
    const first = plan(files, HOST, KEY);
    const after = project({
      'package.json': pkg({ next: '15' }),
      'app/layout.tsx': first.edits.find((e) => e.path === 'app/layout.tsx')!.after,
      '.env.local': first.edits.find((e) => e.path === '.env.local')!.after,
    });
    expect(plan(after, HOST, KEY).done).toBe(true);
  });

  it('leaves a layout without </body> alone and prints what to paste', () => {
    const p = plan(
      project({
        'package.json': pkg({ next: '15' }),
        'app/layout.tsx': 'export default () => null;',
      }),
      HOST,
      KEY,
    );
    expect(p.edits).toEqual([]);
    expect(p.manual).toContain('next/script');
  });

  it('updates an existing key in .env.local without touching other lines', () => {
    const p = plan(
      project({
        'package.json': pkg({ next: '15' }),
        'app/layout.tsx': LAYOUT,
        '.env.local': 'OTHER=1\nNEXT_PUBLIC_REPLAY_KEY=old\n',
      }),
      HOST,
      KEY,
    );
    expect(p.edits.find((e) => e.path === '.env.local')!.after).toBe(
      `OTHER=1\nNEXT_PUBLIC_REPLAY_KEY=${KEY}\nNEXT_PUBLIC_REPLAY_HOST=http://localhost:3000\n`,
    );
  });
});

describe('plan: other frameworks', () => {
  it('Vite: script in index.html through %VITE_REPLAY_*% and values in .env', () => {
    const p = plan(project({ 'package.json': pkg({ vite: '7' }), 'index.html': HTML }), HOST, KEY);
    expect(p.edits.find((e) => e.path === 'index.html')!.after).toContain(
      '<script src="%VITE_REPLAY_HOST%/sdk.js" data-key="%VITE_REPLAY_KEY%" defer></script>',
    );
    expect(p.edits.find((e) => e.path === '.env')!.after).toContain(`VITE_REPLAY_KEY=${KEY}`);
  });

  it('SvelteKit: src/app.html with the PUBLIC_ placeholders', () => {
    const p = plan(
      project({ 'package.json': pkg({ '@sveltejs/kit': '2' }), 'src/app.html': HTML }),
      HOST,
      KEY,
    );
    expect(p.edits.find((e) => e.path === 'src/app.html')!.after).toContain(
      '%sveltekit.env.PUBLIC_REPLAY_KEY%',
    );
    expect(p.edits.find((e) => e.path === '.env')!.after).toContain(
      'PUBLIC_REPLAY_HOST=http://localhost:3000',
    );
  });

  it('Angular and plain HTML: the literal tag before </head>', () => {
    const ng = plan(
      project({ 'package.json': pkg({ '@angular/core': '19' }), 'src/index.html': HTML }),
      HOST,
      KEY,
    );
    expect(ng.edits[0]!.path).toBe('src/index.html');
    expect(ng.edits[0]!.after).toContain(
      `<script src="http://localhost:3000/sdk.js" data-key="${KEY}" defer></script>`,
    );
    const html = plan(project({ 'index.html': HTML }), HOST, KEY);
    expect(html.edits[0]!.after.indexOf('<script')).toBeLessThan(
      html.edits[0]!.after.indexOf('</head>'),
    );
  });

  it('Nuxt: creates a client-only plugin, in app/ for Nuxt 4', () => {
    const v3 = plan(project({ 'package.json': pkg({ nuxt: '3' }) }), HOST, KEY);
    expect(v3.edits[0]).toMatchObject({ path: 'plugins/replay.client.ts', before: null });
    expect(v3.edits[0]!.after).toContain('http://localhost:3000/sdk.js');
    const v4 = plan(project({ 'package.json': pkg({ nuxt: '4' }), 'app/app.vue': '' }), HOST, KEY);
    expect(v4.edits[0]!.path).toBe('app/plugins/replay.client.ts');
  });

  it('Pages Router and unknown projects get instructions, not edits', () => {
    const pages = plan(
      project({ 'package.json': pkg({ next: '15' }), 'pages/_app.tsx': '' }),
      HOST,
      KEY,
    );
    expect(pages.edits).toEqual([]);
    expect(pages.manual).toContain('pages/_app');
    expect(plan(project({}), HOST, KEY).manual).toContain('<head>');
  });
});

describe('arguments', () => {
  it('refuses a secret key and a missing or bad host', () => {
    expect(parseArgs(['--key', 'sk_abc', '--host', 'http://a.test'])).toContain('secret key');
    expect(parseArgs(['--host', 'http://a.test'])).toContain('--key');
    expect(parseArgs(['--key', 'pk_1', '--host', 'nope'])).toContain('--host');
    expect(parseArgs(['--key', 'pk_1', '--host', 'ftp://a.test'])).toContain('--host');
    expect(parseArgs(['--key', 'pk_1', '--host', 'http://a.test', '--yes'])).toMatchObject({
      yes: true,
    });
  });

  it('previews only the new lines', () => {
    expect(addedLines('a\nb\n', 'a\nnew\nb\n')).toEqual(['new']);
  });
});
