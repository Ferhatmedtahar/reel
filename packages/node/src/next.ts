import type { RequestHandler } from './client.ts';
import { getClient, init, wrap } from './index.ts';
import { traceFromHeaders } from './trace.ts';
import type { NodeOptions, WaitUntil } from './types.ts';

/**
 * Next.js glue (App Router, Next 15+). In `instrumentation.ts`:
 *
 *   import { register as registerApp, onRequestError } from '@app/node/next';
 *   export function register() {
 *     registerApp({ host: process.env.APP_HOST!, secretKey: process.env.APP_SECRET_KEY! });
 *   }
 *   export { onRequestError };
 */
export function register(options: NodeOptions): void {
  if (!getClient()) init(options);
}

/** The shape of Next's `Instrumentation.onRequestError`, kept local so this package has no `next` dependency. */
interface NextErrorRequest {
  path: string;
  method: string;
  headers: Record<string, string | string[] | undefined>;
}
interface NextErrorContext {
  routerKind: string;
  /** The route file, e.g. `/app/blog/[slug]`. */
  routePath: string;
  routeType: string;
}

/**
 * Every server error Next.js catches (Server Components, route handlers, server actions, proxy). Next
 * awaits the returned promise, so the send finishes before the function can be frozen.
 */
export async function onRequestError(
  error: unknown,
  request: NextErrorRequest,
  context: NextErrorContext,
): Promise<void> {
  const client = getClient();
  if (!client) return;
  const trace = traceFromHeaders(request.headers);
  const route = (request.path.split('?')[0] || '/').slice(0, 512);
  const ctx = { traceId: trace.traceId, requestId: trace.requestId, route };
  client.captureException(error, ctx);
  client.log(
    'error',
    `${context.routeType} error in ${context.routePath}`,
    {
      routerKind: context.routerKind,
      routeType: context.routeType,
      routePath: context.routePath,
      method: request.method,
    },
    ctx,
  );
  await client.flush();
}

/**
 * Wraps an App Router route handler. Pass Next's `after` so the send happens after the response:
 *
 *   import { after } from 'next/server';
 *   export const POST = withApp(async (req) => Response.json(await pay(req)), { after });
 */
export function withApp<A extends unknown[]>(
  handler: RequestHandler<A>,
  options: { after?: (task: () => Promise<unknown>) => void } = {},
): RequestHandler<A> {
  const after = options.after;
  const waitUntil: WaitUntil | undefined = after ? (p) => after(() => p) : undefined;
  return wrap(handler, { waitUntil });
}
