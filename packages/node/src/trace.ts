const TRACEPARENT = /^[\da-f]{2}-([\da-f]{32})-([\da-f]{16})-[\da-f]{2}$/;

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** A random id for an event. */
export const eventId = (): string =>
  typeof globalThis.crypto.randomUUID === 'function'
    ? globalThis.crypto.randomUUID()
    : randomHex(16);

export interface Trace {
  traceId: string;
  /** The caller's span, when the request came with a `traceparent`. */
  parentId?: string;
  requestId?: string;
}

type HeaderBag =
  | Headers
  | Record<string, string | string[] | undefined>
  | { get(name: string): string | null };

function header(h: HeaderBag, name: string): string | undefined {
  if (typeof (h as Headers).get === 'function') return (h as Headers).get(name) ?? undefined;
  const v = (h as Record<string, string | string[] | undefined>)[name];
  return Array.isArray(v) ? v[0] : v;
}

/**
 * The trace of an incoming request: the W3C `traceparent` the browser SDK adds to your own API calls, so a
 * backend error links to the session that caused it. Without one, a new trace id is made up.
 */
export function traceFromHeaders(headers: HeaderBag): Trace {
  const m = TRACEPARENT.exec((header(headers, 'traceparent') ?? '').trim().toLowerCase());
  const requestId = header(headers, 'x-request-id')?.slice(0, 64);
  if (m && !/^0+$/.test(m[1]!)) return { traceId: m[1]!, parentId: m[2]!, requestId };
  return { traceId: randomHex(16), requestId };
}
