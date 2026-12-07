/** Resolves a provider to its singleton instance. Scoped: only sees what the calling module may see. */
export type Inject = <T>(provider: Provider<T>) => T;

/**
 * A provider is a lazily built singleton. The provider object is also its own injection token,
 * so `inject(UsersService)` is fully typed with no string keys.
 */
export interface Provider<T> {
  readonly name: string;
  readonly factory: (inject: Inject) => T;
}

export function defineProvider<T>(name: string, factory: (inject: Inject) => T): Provider<T> {
  return { name, factory };
}
