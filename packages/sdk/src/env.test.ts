import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

const init = vi.hoisted(() => vi.fn());
vi.mock('./index.ts', () => ({ init }));

import { initFromEnv } from './env.ts';

const NAMES = ['NEXT_PUBLIC_REPLAY_KEY', 'NEXT_PUBLIC_REPLAY_HOST', 'NEXT_PUBLIC_REPLAY_SAMPLE'];

beforeEach(() => {
  init.mockClear();
  for (const n of NAMES) delete process.env[n];
});
afterEach(() => {
  for (const n of NAMES) delete process.env[n];
});

describe('start from the environment', () => {
  it('starts with the key and host from the NEXT_PUBLIC_REPLAY_* variables', () => {
    process.env.NEXT_PUBLIC_REPLAY_KEY = 'pk_abc';
    process.env.NEXT_PUBLIC_REPLAY_HOST = 'https://analytics.example.com';
    initFromEnv();
    expect(init).toHaveBeenCalledWith({
      key: 'pk_abc',
      host: 'https://analytics.example.com',
      replay: {},
    });
  });

  it('does nothing when the key or the host is missing', () => {
    process.env.NEXT_PUBLIC_REPLAY_KEY = 'pk_abc';
    initFromEnv();
    delete process.env.NEXT_PUBLIC_REPLAY_KEY;
    process.env.NEXT_PUBLIC_REPLAY_HOST = 'https://analytics.example.com';
    initFromEnv();
    expect(init).not.toHaveBeenCalled();
  });

  it('passes an optional share of sessions to record', () => {
    process.env.NEXT_PUBLIC_REPLAY_KEY = 'pk_abc';
    process.env.NEXT_PUBLIC_REPLAY_HOST = 'https://analytics.example.com';
    process.env.NEXT_PUBLIC_REPLAY_SAMPLE = '0.25';
    initFromEnv();
    expect(init).toHaveBeenCalledWith(expect.objectContaining({ replay: { sampleRate: 0.25 } }));
  });

  it('importing the Next.js entry starts tracking once, and <Replay /> renders nothing', async () => {
    process.env.NEXT_PUBLIC_REPLAY_KEY = 'pk_abc';
    process.env.NEXT_PUBLIC_REPLAY_HOST = 'https://analytics.example.com';
    const { Replay } = await import('./next.ts');
    expect(init).toHaveBeenCalledTimes(1);
    expect(Replay()).toBeNull();
  });
});
