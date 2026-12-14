import { describe, expect, it } from 'vite-plus/test';
import { SUPPORTED_FRAMEWORKS } from './frameworks.tsx';

describe('supported frameworks', () => {
  it('has unique ids', () => {
    const ids = SUPPORTED_FRAMEWORKS.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('lists the frameworks the setup wizard handles, in order', () => {
    expect(SUPPORTED_FRAMEWORKS.map((f) => f.label)).toEqual([
      'Next.js',
      'React',
      'Vue',
      'Svelte',
      'SvelteKit',
      'Nuxt',
      'Angular',
      'HTML',
    ]);
  });

  it('gives every entry an icon', () => {
    for (const f of SUPPORTED_FRAMEWORKS) expect(f.icon).toBeTruthy();
  });

  it('uses the text colour only for Next.js', () => {
    expect(SUPPORTED_FRAMEWORKS.filter((f) => f.color === null).map((f) => f.id)).toEqual(['next']);
  });
});
