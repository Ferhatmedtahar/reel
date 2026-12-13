import { describe, expect, it } from 'vite-plus/test';
import { setupCommand } from './install-panel.tsx';

describe('setup command', () => {
  it('pipes the script from this server and passes the public key and the address', () => {
    expect(setupCommand('http://localhost:3000', 'pk_1')).toBe(
      'curl -fsSL http://localhost:3000/setup.js | node - --key pk_1 --host http://localhost:3000 --yes',
    );
  });
});
