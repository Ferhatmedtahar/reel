import { NodeClient, type RequestHandler, type WrapOptions } from './client.ts';
import type { EventContext, LogLevel, NodeOptions } from './types.ts';

export { NodeClient, MAX_QUEUE, type RequestHandler, type WrapOptions } from './client.ts';
export { traceFromHeaders, type Trace } from './trace.ts';
export type { EventContext, LogLevel, NodeOptions, WaitUntil } from './types.ts';

// Bundlers can load this module more than once (Next.js does per runtime); one client per process.
const KEY = Symbol.for('@app/node.client');
const slot = globalThis as unknown as { [KEY]?: NodeClient };

/** Starts the SDK. Call once, e.g. in Next.js `instrumentation.ts` or at the top of a Lambda handler file. */
export function init(options: NodeOptions): NodeClient {
  slot[KEY] = new NodeClient(options);
  return slot[KEY];
}

/** The client `init` made, or undefined before `init`. */
export const getClient = (): NodeClient | undefined => slot[KEY];

export function captureException(err: unknown, ctx?: EventContext): void {
  getClient()?.captureException(err, ctx);
}

export function log(
  level: LogLevel,
  message: string,
  attrs?: Record<string, unknown>,
  ctx?: EventContext,
): void {
  getClient()?.log(level, message, attrs, ctx);
}

/** Sends what is queued. Resolves true when there was nothing to send or everything was accepted. */
export function flush(timeoutMs?: number): Promise<boolean> {
  return getClient()?.flush(timeoutMs) ?? Promise.resolve(true);
}

/** See `NodeClient.wrap`. Before `init`, the handler runs unwrapped. */
export function wrap<A extends unknown[]>(
  handler: RequestHandler<A>,
  options?: WrapOptions,
): RequestHandler<A> {
  return (req, ...rest) => {
    const client = getClient();
    return client ? client.wrap(handler, options)(req, ...rest) : handler(req, ...rest);
  };
}
