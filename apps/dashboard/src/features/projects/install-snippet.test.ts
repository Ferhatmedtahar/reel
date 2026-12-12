import { describe, expect, it } from 'vite-plus/test';
import { snippetFor } from './install-snippet.tsx';

describe('install snippets', () => {
  it('the script tag carries the key and the host', () => {
    expect(snippetFor('script', 'pk_1', 'https://a.test').code).toBe(
      '<script src="https://a.test/sdk.js" data-key="pk_1" defer></script>',
    );
  });
  it('Next.js uses the NEXT_PUBLIC_REPLAY_* names the package reads', () => {
    const { code } = snippetFor('next', 'pk_1', 'https://a.test');
    expect(code).toContain('NEXT_PUBLIC_REPLAY_KEY=pk_1');
    expect(code).toContain('NEXT_PUBLIC_REPLAY_HOST=https://a.test');
    expect(code).toContain("from '@app/web/next'");
  });
  it('Vite reads the key from import.meta.env in the app, not in the package', () => {
    const { code } = snippetFor('vite', 'pk_1', 'https://a.test');
    expect(code).toContain('VITE_REPLAY_KEY=pk_1');
    expect(code).toContain('import.meta.env.VITE_REPLAY_KEY');
  });
});
