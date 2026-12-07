import type { Controller } from './controller.ts';
import type { Provider } from './provider.ts';

export interface Module {
  readonly name: string;
  readonly imports: Module[];
  readonly providers: Provider<unknown>[];
  readonly controllers: Controller[];
  /** Subset of `providers` that importing modules may inject. Everything else is private. */
  readonly exports: Provider<unknown>[];
}

export interface ModuleDef {
  name: string;
  imports?: Module[];
  providers?: Provider<unknown>[];
  controllers?: Controller[];
  exports?: Provider<unknown>[];
}

export function defineModule(def: ModuleDef): Module {
  const providers = def.providers ?? [];
  const exports = def.exports ?? [];
  for (const p of exports) {
    if (!providers.includes(p)) {
      throw new Error(`Module ${def.name} exports "${p.name}" but does not provide it`);
    }
  }
  return {
    name: def.name,
    imports: def.imports ?? [],
    providers,
    controllers: def.controllers ?? [],
    exports,
  };
}
