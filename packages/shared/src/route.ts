/**
 * Zero-dependency helpers shared by the SDK and the server (import them as `@app/shared/route`).
 * The SDK must not pull zod into its bundle, so nothing here may import anything.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC = /^\d+$/;
const LONG_HEX = /^[0-9a-f]{24,}$/i;

/** `/courses/42/lessons/9` becomes `/courses/:id/lessons/:id`. Accepts a full URL or a path. */
export function normalizeRoute(input: string): string {
  let path = input;
  try {
    path = new URL(input, 'http://x').pathname;
  } catch {
    // not a URL: treat the input as a path
  }
  const segments = path
    .split('/')
    .filter(Boolean)
    .map((s) => (NUMERIC.test(s) || UUID.test(s) || LONG_HEX.test(s) ? ':id' : s));
  const joined = `/${segments.join('/')}`;
  return joined.length > 512 ? joined.slice(0, 512) : joined;
}

const MAX_QUERY_KEYS = 20;

/**
 * Keeps origin and path, drops the hash, and keeps query KEYS only. Values can hold tokens or personal
 * data, so they never leave the browser (brief section 9). `/a?token=1&x=2#h` becomes `/a?token&x`.
 */
export function sanitizeUrl(input: string): string {
  try {
    const u = new URL(input);
    const keys = [...new Set(u.searchParams.keys())].slice(0, MAX_QUERY_KEYS);
    const query = keys.length ? `?${keys.map(encodeURIComponent).join('&')}` : '';
    return `${u.origin}${u.pathname}${query}`;
  } catch {
    return input.split(/[?#]/)[0]?.slice(0, 2048) ?? '';
  }
}
