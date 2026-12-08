import type { Context } from 'hono';
import type { z } from 'zod';
import type { Inject, Provider } from './provider.ts';

export interface RequestContext {
  /** Raw Hono context. Guards use it to read cookies/headers and to stash per-request data with `set`. */
  http: Context;
}

/** Runs before the handler. Throw an AppException to deny. */
export type GuardFn = (ctx: RequestContext) => void | Promise<void>;
export type Guard = Provider<GuardFn>;

/** Wraps the handler. Call `next()` to continue; may transform the result or the error. */
export type InterceptorFn = (ctx: RequestContext, next: () => Promise<unknown>) => Promise<unknown>;
export type Interceptor = Provider<InterceptorFn>;

export interface RouteSchemas {
  query?: z.ZodType;
  body?: z.ZodType;
  params?: z.ZodType;
}

type Parsed<S, K extends keyof RouteSchemas> =
  S extends Record<K, z.ZodType> ? z.output<S[K]> : undefined;

export interface HandlerArgs<S extends RouteSchemas> extends RequestContext {
  query: Parsed<S, 'query'>;
  body: Parsed<S, 'body'>;
  params: Parsed<S, 'params'>;
}

export type Method = 'get' | 'post' | 'put' | 'patch' | 'delete' | 'options';

export interface RouteDef {
  method: Method;
  path: string;
  schemas: RouteSchemas;
  guards: Guard[];
  handler: (args: HandlerArgs<RouteSchemas>) => unknown;
}

export interface RouteOptions<S extends RouteSchemas> {
  schemas?: S;
  guards?: Guard[];
}

export interface RouteBuilder {
  get<S extends RouteSchemas = {}>(
    path: string,
    handler: (args: HandlerArgs<S>) => unknown,
    options?: RouteOptions<S>,
  ): RouteDef;
  post<S extends RouteSchemas = {}>(
    path: string,
    handler: (args: HandlerArgs<S>) => unknown,
    options?: RouteOptions<S>,
  ): RouteDef;
  put<S extends RouteSchemas = {}>(
    path: string,
    handler: (args: HandlerArgs<S>) => unknown,
    options?: RouteOptions<S>,
  ): RouteDef;
  patch<S extends RouteSchemas = {}>(
    path: string,
    handler: (args: HandlerArgs<S>) => unknown,
    options?: RouteOptions<S>,
  ): RouteDef;
  delete<S extends RouteSchemas = {}>(
    path: string,
    handler: (args: HandlerArgs<S>) => unknown,
    options?: RouteOptions<S>,
  ): RouteDef;
  /** CORS preflight. Mostly useful for public endpoints such as ingest. */
  options<S extends RouteSchemas = {}>(
    path: string,
    handler: (args: HandlerArgs<S>) => unknown,
    options?: RouteOptions<S>,
  ): RouteDef;
}

export interface Controller {
  prefix: string;
  guards: Guard[];
  interceptors: Interceptor[];
  build: (tools: { inject: Inject; route: RouteBuilder }) => RouteDef[];
}

function makeRoute(method: Method) {
  return <S extends RouteSchemas = {}>(
    path: string,
    handler: (args: HandlerArgs<S>) => unknown,
    options: RouteOptions<S> = {},
  ): RouteDef => ({
    method,
    path,
    schemas: options.schemas ?? {},
    guards: options.guards ?? [],
    handler: handler as RouteDef['handler'],
  });
}

const routeBuilder: RouteBuilder = {
  get: makeRoute('get'),
  post: makeRoute('post'),
  put: makeRoute('put'),
  patch: makeRoute('patch'),
  delete: makeRoute('delete'),
  options: makeRoute('options'),
};

/**
 * A controller maps HTTP routes to service calls. It validates input (via route schemas) and delegates.
 * Business logic belongs in services, SQL in repos.
 */
export function defineController(
  prefix: string,
  options: { guards?: Guard[]; interceptors?: Interceptor[] },
  build: Controller['build'],
): Controller {
  return {
    prefix,
    guards: options.guards ?? [],
    interceptors: options.interceptors ?? [],
    build,
  };
}

export { routeBuilder };
