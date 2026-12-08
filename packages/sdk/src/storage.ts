export interface Store {
  get(name: string): string | null;
  set(name: string, value: string): void;
  remove(name: string): void;
}

/**
 * localStorage when it works, memory when it does not (private mode, blocked storage, SSR).
 * Never cookies: the SDK sets none (brief section 5).
 */
export function createStore(): Store {
  const memory = new Map<string, string>();
  let ls: Storage | null = null;
  try {
    const probe = '_app_probe';
    globalThis.localStorage.setItem(probe, '1');
    globalThis.localStorage.removeItem(probe);
    ls = globalThis.localStorage;
  } catch {
    ls = null;
  }
  return {
    get(name) {
      try {
        return ls ? ls.getItem(name) : (memory.get(name) ?? null);
      } catch {
        return memory.get(name) ?? null;
      }
    },
    set(name, value) {
      memory.set(name, value);
      try {
        ls?.setItem(name, value);
      } catch {
        // storage full or blocked: memory still holds it for this page
      }
    },
    remove(name) {
      memory.delete(name);
      try {
        ls?.removeItem(name);
      } catch {
        // ignore
      }
    },
  };
}
