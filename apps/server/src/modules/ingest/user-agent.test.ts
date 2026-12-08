import { describe, expect, it } from 'vite-plus/test';
import { isBot, parseUserAgent } from './user-agent.ts';

describe('parseUserAgent', () => {
  it.each([
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      { device: 'mobile', browser: 'Safari', os: 'iOS' },
    ],
    [
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36',
      { device: 'mobile', browser: 'Chrome', os: 'Android' },
    ],
    [
      'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1',
      { device: 'tablet', browser: 'Safari', os: 'iOS' },
    ],
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Gecko/20100101 Firefox/132.0',
      { device: 'desktop', browser: 'Firefox', os: 'macOS' },
    ],
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36 Edg/130.0',
      { device: 'desktop', browser: 'Edge', os: 'Windows' },
    ],
  ])('%s', (ua, expected) => {
    expect(parseUserAgent(ua)).toEqual(expected);
  });

  it('falls back to Other and never returns a version', () => {
    expect(parseUserAgent(undefined)).toEqual({ device: 'desktop', browser: 'Other', os: 'Other' });
  });
});

describe('isBot', () => {
  it('flags crawlers, headless browsers, http libraries and a missing agent', () => {
    for (const ua of [
      'Googlebot/2.1',
      'HeadlessChrome/130',
      'python-requests/2.31',
      undefined,
      '',
    ]) {
      expect(isBot(ua)).toBe(true);
    }
  });
  it('lets real browsers through', () => {
    expect(isBot('Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36')).toBe(false);
  });
});
