import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

const SRC = import.meta.dirname;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
  );
}

const all = files(SRC)
  .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
  .map((f) => ({ path: relative(SRC, f).split(sep).join('/'), text: readFileSync(f, 'utf8') }));

const importsOf = (text: string) =>
  [...text.matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)].map((m) => m[1]!);

describe('architecture rules', () => {
  it('the scan itself sees the code (guards against a vacuous pass)', () => {
    const repos = all.filter((f) => f.path.endsWith('.repo.ts'));
    expect(repos.length).toBeGreaterThanOrEqual(6);
    expect(repos.every((f) => importsOf(f.text).some((i) => i.includes('drizzle-orm')))).toBe(true);
    expect(all.filter((f) => f.path.endsWith('.controller.ts')).length).toBeGreaterThanOrEqual(7);
  });

  it('only repos, database/, seed/ and testing/ touch the database libraries or schema', () => {
    const allowed = (p: string) => p.endsWith('.repo.ts') || /^(database|seed|testing)\//.test(p);
    const offenders = all
      .filter((f) => !allowed(f.path))
      .filter((f) =>
        importsOf(f.text).some((i) => /drizzle-orm|better-sqlite3|database\/schema/.test(i)),
      )
      .map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it('controllers never import repos or the database', () => {
    const offenders = all
      .filter((f) => f.path.endsWith('.controller.ts'))
      .filter((f) => importsOf(f.text).some((i) => /\.repo\.ts$|database\//.test(i)))
      .map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it('a module reaches into another module only through its service, guard or module file', () => {
    const offenders: string[] = [];
    for (const f of all) {
      const mine = /^modules\/([^/]+)\//.exec(f.path)?.[1];
      if (!mine) continue;
      for (const i of importsOf(f.text)) {
        const other = /modules\/([^/]+)\/(.+)$/.exec(i);
        if (!other || other[1] === mine) continue;
        if (!/\.(service|module|guard)\.ts$/.test(other[2]!)) offenders.push(`${f.path} -> ${i}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('core/ knows nothing about features', () => {
    const offenders = all
      .filter((f) => f.path.startsWith('core/'))
      .filter((f) => importsOf(f.text).some((i) => /modules\/|database\/|config\//.test(i)))
      .map((f) => f.path);
    expect(offenders).toEqual([]);
  });
});
