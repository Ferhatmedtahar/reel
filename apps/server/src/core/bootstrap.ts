import { Hono, type Context } from 'hono';
import type {
  Controller,
  Guard,
  GuardFn,
  Interceptor,
  InterceptorFn,
  RequestContext,
  RouteDef,
} from './controller.ts';
import { routeBuilder } from './controller.ts';
import { ValidationException, BadRequestException } from './exceptions.ts';
import type { Module } from './module.ts';
import type { Inject, Provider } from './provider.ts';
import type { ZodType } from 'zod';

export interface BootstrapOptions {
  /** Run on every route, before controller and route guards. Resolved from the root module scope. */
  globalGuards?: Guard[];
  /** Outermost interceptors on every route. Resolved from the root module scope. */
  globalInterceptors?: Interceptor[];
  /** Runs on the fresh Hono app before any controller is mounted. Use for middleware that must wrap every route. */
  beforeRoutes?: (app: Hono, inject: Inject) => void;
  /** Tests: replace a provider with a fixed value. */
  overrides?: ReadonlyArray<readonly [Provider<unknown>, unknown]>;
}

/** Test helper: typed replacement of a provider's value. */
export function override<T>(
  provider: Provider<T>,
  value: T,
): readonly [Provider<unknown>, unknown] {
  return [provider, value];
}

export interface Container {
  /** Resolve with the root module's visibility. For bootstrap code and tests, not for feature code. */
  inject: Inject;
  /** Inject function limited to what `module` may see. */
  injectFor(module: Module): Inject;
  /** Run shutdown hooks, in reverse creation order. */
  close(): Promise<void>;
}

export interface Application {
  app: Hono;
  container: Container;
}

function collectModules(root: Module): Module[] {
  const seen = new Set<Module>();
  const walk = (m: Module) => {
    if (seen.has(m)) return;
    seen.add(m);
    m.imports.forEach(walk);
  };
  walk(root);
  return [...seen];
}

/** Providers a module may inject: its own, plus the exports of the modules it imports. */
function visibleProviders(m: Module): Set<Provider<unknown>> {
  const visible = new Set<Provider<unknown>>(m.providers);
  for (const imported of m.imports) imported.exports.forEach((p) => visible.add(p));
  return visible;
}

function buildContainer(modules: Module[], root: Module, opts: BootstrapOptions): Container {
  const owner = new Map<Provider<unknown>, Module>();
  for (const m of modules) {
    for (const p of m.providers) {
      const existing = owner.get(p);
      if (existing) {
        throw new Error(`Provider "${p.name}" is declared in both ${existing.name} and ${m.name}`);
      }
      owner.set(p, m);
    }
  }
  const overrides = new Map<Provider<unknown>, unknown>(opts.overrides ?? []);
  const instances = new Map<Provider<unknown>, unknown>();
  const building = new Set<Provider<unknown>>();

  const scopedInject = (m: Module): Inject => {
    const visible = visibleProviders(m);
    return <T>(provider: Provider<T>): T => {
      if (!visible.has(provider)) {
        throw new Error(
          `Module ${m.name} cannot inject "${provider.name}": ` +
            `provide it in ${m.name}, or import the module that exports it`,
        );
      }
      return instantiate(provider);
    };
  };

  const instantiate = <T>(provider: Provider<T>): T => {
    if (instances.has(provider)) return instances.get(provider) as T;
    if (overrides.has(provider)) {
      instances.set(provider, overrides.get(provider));
      return overrides.get(provider) as T;
    }
    const declaringModule = owner.get(provider);
    if (!declaringModule)
      throw new Error(`Provider "${provider.name}" is not provided by any module`);
    if (building.has(provider))
      throw new Error(`Circular dependency while building "${provider.name}"`);
    building.add(provider);
    try {
      const instance = provider.factory(scopedInject(declaringModule));
      instances.set(provider, instance);
      return instance;
    } finally {
      building.delete(provider);
    }
  };

  return {
    inject: scopedInject(root),
    injectFor: scopedInject,
    async close() {
      for (const instance of [...instances.values()].reverse()) {
        const hook = (instance as { onShutdown?: () => unknown } | null)?.onShutdown;
        if (typeof hook === 'function') await hook.call(instance);
      }
    },
  };
}

async function readJson(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new BadRequestException('Request body must be valid JSON');
  }
}

function parseWith(schema: ZodType | undefined, input: unknown, where: string): unknown {
  if (!schema) return undefined;
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ValidationException({ where, issues: result.error.issues });
  }
  return result.data;
}

function mountController(
  app: Hono,
  controller: Controller,
  moduleInject: Inject,
  global: { guards: GuardFn[]; interceptors: InterceptorFn[] },
) {
  const routes: RouteDef[] = controller.build({ inject: moduleInject, route: routeBuilder });
  const interceptors = [
    ...global.interceptors,
    ...controller.interceptors.map((i) => moduleInject(i)),
  ];

  for (const route of routes) {
    const guards = [
      ...global.guards,
      ...controller.guards.map((g) => moduleInject(g)),
      ...route.guards.map((g) => moduleInject(g)),
    ];
    const path = (controller.prefix + route.path).replace(/\/+$/, '') || '/';

    app[route.method](path, async (c) => {
      const ctx: RequestContext = { http: c };

      // Order: guards, interceptors (onion), pipes, handler.
      for (const guard of guards) await guard(ctx);

      const run = async (): Promise<unknown> => {
        const query = parseWith(route.schemas.query, c.req.query(), 'query');
        const params = parseWith(route.schemas.params, c.req.param(), 'params');
        const body = route.schemas.body
          ? parseWith(route.schemas.body, await readJson(c), 'body')
          : undefined;
        return route.handler({ http: c, query, params, body } as never);
      };
      const pipeline = interceptors.reduceRight<() => Promise<unknown>>(
        (next, interceptor) => () => interceptor(ctx, next),
        run,
      );

      const result = await pipeline();
      if (result instanceof Response) return result;
      if (result === undefined) return c.body(null, 204);
      return c.json(result as never);
    });
  }
}

/** Wires modules, providers and controllers into one Hono app. */
export function createApplication(root: Module, opts: BootstrapOptions = {}): Application {
  const modules = collectModules(root);
  const container = buildContainer(modules, root, opts);
  const app = new Hono();
  opts.beforeRoutes?.(app, container.inject);
  const global = {
    guards: (opts.globalGuards ?? []).map((g) => container.inject(g)),
    interceptors: (opts.globalInterceptors ?? []).map((i) => container.inject(i)),
  };

  for (const m of modules) {
    const moduleInject = container.injectFor(m);
    for (const controller of m.controllers) {
      mountController(app, controller, moduleInject, global);
    }
  }
  return { app, container };
}
