import { describe, expect, it } from 'vite-plus/test';
import { cleanBody, cleanHeaders, MAX_CAPTURED_BODY_BYTES } from './network-capture.ts';

describe('cleanHeaders', () => {
  it('lowercases names and always hides credentials', () => {
    expect(
      cleanHeaders({
        'Content-Type': 'application/json',
        Authorization: 'Bearer abc.def-ghi_123',
        Cookie: 'a=b',
        'X-Custom-Token': 'zzz',
      }),
    ).toEqual({
      'content-type': 'application/json',
      authorization: '[redacted]',
      cookie: '[redacted]',
      'x-custom-token': '[redacted]',
    });
  });
  it('scrubs emails in ordinary values and cuts long ones', () => {
    const out = cleanHeaders({ 'X-User': 'ada@example.com', 'X-Long': 'a'.repeat(500) });
    expect(out['x-user']).toBe('[email]');
    expect(out['x-long']).toHaveLength(200);
  });
  it('keeps at most 30 headers', () => {
    const many = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`h${i}`, 'v']));
    expect(Object.keys(cleanHeaders(many))).toHaveLength(30);
  });
});

describe('cleanBody', () => {
  it('replaces credential fields in JSON at any depth and scrubs strings', () => {
    const out = JSON.parse(
      cleanBody(
        JSON.stringify({
          email: 'ada@example.com',
          password: 'hunter2',
          nested: { api_key: 'k', card: '4242 4242 4242 4242', ok: 1 },
        }),
      ),
    );
    expect(out).toEqual({
      email: '[email]',
      password: '[redacted]',
      nested: { api_key: '[redacted]', card: '[number]', ok: 1 },
    });
  });
  it('scrubs plain text', () => {
    expect(cleanBody('hello ada@example.com')).toBe('hello [email]');
  });
  it('cuts long bodies', () => {
    expect(cleanBody('x'.repeat(10_000)).length).toBeLessThanOrEqual(MAX_CAPTURED_BODY_BYTES + 1);
  });
});
