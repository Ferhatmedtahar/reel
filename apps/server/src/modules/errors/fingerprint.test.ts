import { describe, expect, it } from 'vite-plus/test';
import { fingerprint, inAppFrames, normalizeMessage } from './fingerprint.ts';

const chromeStack = (line: number) => `TypeError: x is undefined
    at renderCart (https://shop.test/assets/cart-3fA9xQ2b.js:${line}:15)
    at https://shop.test/assets/app-9Zx81QpL.js:7:9
    at Array.map (<anonymous>)
    at useThing (https://shop.test/node_modules/react/index.js:5:5)
    at onClick (https://shop.test/assets/cart-3fA9xQ2b.js:90:3)`;

describe('normalizeMessage', () => {
  it('turns ids, numbers, urls and hex into placeholders', () => {
    expect(
      normalizeMessage(
        'Failed to load https://api.test/users/42?x=1 for 7f9c0f1e-1111-2222-3333-444455556666 at 0xDEAD after 3.5s',
      ),
    ).toBe('Failed to load <url> for <uuid> at <hex> after <n>s');
  });
  it('collapses whitespace and caps the length', () => {
    expect(normalizeMessage('a\n\n  b')).toBe('a b');
    expect(normalizeMessage('x'.repeat(1000))).toHaveLength(300);
  });
});

describe('inAppFrames', () => {
  it('keeps the first three app frames, drops line numbers, vendor code and anonymous natives', () => {
    expect(inAppFrames(chromeStack(10))).toEqual([
      'renderCart@/assets/cart.js',
      '<anonymous>@/assets/app.js',
      'onClick@/assets/cart.js',
    ]);
  });
  it('reads the Firefox and Safari shape', () => {
    expect(
      inAppFrames(
        'renderCart@https://shop.test/a/cart.js:10:5\nmain@https://shop.test/a/app.js:1:1',
      ),
    ).toEqual(['renderCart@/a/cart.js', 'main@/a/app.js']);
  });
  it('handles a missing or garbage stack', () => {
    expect(inAppFrames(undefined)).toEqual([]);
    expect(inAppFrames('nonsense\n\n???')).toEqual([]);
  });
});

describe('fingerprint', () => {
  it('is stable when only line numbers, ids or the build hash change', () => {
    const a = fingerprint('TypeError', 'Cannot read item 42', chromeStack(10));
    const b = fingerprint(
      'TypeError',
      'Cannot read item 7',
      chromeStack(999).replaceAll('3fA9xQ2b', 'Qq8Zr3Lm'),
    );
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{40}$/);
  });
  it('differs by error type, message shape or code location', () => {
    const base = fingerprint('TypeError', 'boom', chromeStack(1));
    expect(fingerprint('RangeError', 'boom', chromeStack(1))).not.toBe(base);
    expect(fingerprint('TypeError', 'other', chromeStack(1))).not.toBe(base);
    expect(
      fingerprint('TypeError', 'boom', chromeStack(1).replace('renderCart', 'renderOther')),
    ).not.toBe(base);
  });
  it('works without a stack', () => {
    expect(fingerprint('Error', 'x')).toBe(fingerprint('Error', 'x', ''));
  });
});
