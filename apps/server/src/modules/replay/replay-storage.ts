import { mkdirSync, readFileSync, rmSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { Config } from '../../config/config.ts';
import { defineProvider } from '../../core/index.ts';

/**
 * Where recording bytes live. The database only holds the key. A second driver (S3) would implement the
 * same four methods; nothing else in the app knows the bytes are on a disk.
 */
export interface ReplayStorageDriver {
  put(key: string, bytes: Uint8Array): void;
  get(key: string): Uint8Array | undefined;
  delete(key: string): void;
}

/** A path piece may only be letters, digits, `-` and `_`. Anything else is replaced, so a key never escapes. */
const safe = (s: string): string => s.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64) || '_';

/** `<project>/<yyyy-mm-dd>/<sessionHash>/<seq>.json.gz`: one folder per day makes retention a cheap delete. */
export function replayKey(
  projectId: string,
  day: string,
  sessionHash: string,
  seq: number,
): string {
  return [safe(projectId), safe(day), safe(sessionHash), `${seq}.json.gz`].join('/');
}

export function createDiskDriver(root: string): ReplayStorageDriver {
  const base = resolve(root);
  const pathFor = (key: string): string => {
    const full = resolve(base, key);
    // Defence in depth: keys are built from sanitized pieces, but a bad key must never leave the root.
    if (!full.startsWith(base + sep)) throw new Error('Invalid storage key');
    return full;
  };
  return {
    put(key, bytes) {
      const file = pathFor(key);
      mkdirSync(dirname(file), { recursive: true });
      const tmp = `${file}.tmp`;
      writeFileSync(tmp, bytes);
      renameSync(tmp, file); // atomic: a reader never sees half a chunk
    },
    get(key) {
      const file = pathFor(key);
      return existsSync(file) ? readFileSync(file) : undefined;
    },
    delete(key) {
      rmSync(pathFor(key), { force: true });
    },
  };
}

export const ReplayStorage = defineProvider<ReplayStorageDriver>('ReplayStorage', (inject) => {
  const config = inject(Config);
  return createDiskDriver(join(config.DATA_DIR, 'replay'));
});
