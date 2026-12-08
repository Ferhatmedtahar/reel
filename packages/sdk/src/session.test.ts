import { describe, expect, it } from 'vite-plus/test';
import { IDLE_MS, MAX_SESSION_MS, createSessionManager } from './session.ts';
import { createStore } from './storage.ts';

describe('session manager', () => {
  const setup = () => {
    let t = 1_000_000;
    const store = createStore();
    store.remove('_app_sid');
    const m = createSessionManager(store, () => t);
    return { m, advance: (ms: number) => (t += ms) };
  };

  it('keeps one session while the user is active', () => {
    const { m, advance } = setup();
    const id = m.touch();
    advance(IDLE_MS - 1);
    expect(m.touch()).toBe(id);
    advance(IDLE_MS - 1);
    expect(m.touch()).toBe(id); // activity pushes the idle deadline forward
  });

  it('rotates after 30 minutes idle', () => {
    const { m, advance } = setup();
    const id = m.touch();
    advance(IDLE_MS + 1);
    expect(m.touch()).not.toBe(id);
  });

  it('rotates after 24 hours even if the user never went idle', () => {
    const { m, advance } = setup();
    const id = m.touch();
    for (let i = 0; i < 49; i++) {
      advance(MAX_SESSION_MS / 48);
      m.touch();
    }
    expect(m.touch()).not.toBe(id);
  });
});
