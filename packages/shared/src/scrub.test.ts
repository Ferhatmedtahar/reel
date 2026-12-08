import { describe, expect, it } from 'vite-plus/test';
import { scrubText } from './scrub.ts';

describe('scrubText', () => {
  it('masks emails', () => {
    expect(scrubText('mail ada.l+x@example.co.uk failed')).toBe('mail [email] failed');
  });

  it('masks long digit runs such as card numbers', () => {
    expect(scrubText('card 4242 4242 4242 4242 declined')).toBe('card [number] declined');
    expect(scrubText('order 12345 shipped')).toBe('order 12345 shipped');
  });

  it('masks keys, bearer tokens and JWTs', () => {
    expect(scrubText('key sk_abcdefgh1234 used')).toBe('key [secret] used');
    expect(scrubText('Authorization: Bearer abc.def-ghi_123')).toBe('Authorization: [secret]');
    expect(scrubText('token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig')).toBe('token [secret]');
  });

  it('leaves ordinary text alone', () => {
    expect(scrubText('GET /api/users/:id took 120ms')).toBe('GET /api/users/:id took 120ms');
  });
});
