import { describe, expect, it } from 'vite-plus/test';
import { ConfigError, loadConfig } from './config.ts';

const valid = {
  PUBLIC_URL: 'https://analytics.example.com',
  ADMIN_PASSWORD: 'correct-horse',
  SESSION_SECRET: 'a-long-enough-secret',
};

describe('loadConfig', () => {
  it('applies defaults', () => {
    const c = loadConfig(valid);
    expect(c.PORT).toBe(3000);
    expect(c.DATA_DIR).toBe('/data');
    expect(c.RETENTION_DAYS_EVENTS).toBe(90);
    expect(c.REPLAY_MAX_BYTES_PER_SESSION).toBe(10_485_760);
  });

  it('fails with one readable line per problem', () => {
    try {
      loadConfig({ PORT: 'abc', ADMIN_PASSWORD: 'short' });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigError);
      const message = (err as ConfigError).message;
      expect(message).toContain('PORT');
      expect(message).toContain('PUBLIC_URL');
      expect(message).toContain('ADMIN_PASSWORD: must be at least 8 characters');
      expect(message).toContain('SESSION_SECRET');
    }
  });
});
