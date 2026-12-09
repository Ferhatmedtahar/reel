import {
  SETTING_DEFS,
  SETTING_KEYS,
  type SettingKey,
  type SettingSource,
  type SettingView,
} from '@app/shared';
import { Config } from '../../config/config.ts';
import { LoggerProvider } from '../../common/logger.ts';
import { ConflictException, defineProvider, ValidationException } from '../../core/index.ts';
import { decryptSecret, encryptSecret } from './settings.crypto.ts';
import { SettingsRepo } from './settings.repo.ts';

type Value = string | number | boolean;

/**
 * One place that answers "what is this setting right now?". Order: environment variable, then what an admin
 * saved in the dashboard, then the built-in default. Reads come from the database on every call (a primary
 * key lookup on a tiny table), so a change applies at once with no restart.
 */
export const SettingsService = defineProvider('SettingsService', (inject) => {
  const repo = inject(SettingsRepo);
  const config = inject(Config);
  const logger = inject(LoggerProvider);

  const isSecret = (key: SettingKey) => SETTING_DEFS[key].kind === 'secret';

  function saved(key: SettingKey): Value | undefined {
    const row = repo.all().find((r) => r.key === key);
    if (!row) return undefined;
    if (isSecret(key)) {
      const plain = decryptSecret(config.SESSION_SECRET, row.value);
      // SESSION_SECRET changed or the row was altered: treat as not set rather than crash the alert path.
      if (plain === null) logger.warn({ key }, 'saved setting could not be decrypted; ignoring it');
      return plain ?? undefined;
    }
    try {
      return JSON.parse(row.value) as Value;
    } catch {
      return undefined;
    }
  }

  function resolve(key: SettingKey): { value: Value | undefined; source: SettingSource } {
    const env = SETTING_DEFS[key].env;
    const envValue = (config as unknown as Record<string, Value | undefined>)[env];
    if (config.fromEnv.has(env)) return { value: envValue, source: 'env' };
    const fromDb = saved(key);
    if (fromDb !== undefined) return { value: fromDb, source: 'dashboard' };
    return { value: envValue, source: 'default' };
  }

  const list = (): SettingView[] =>
    SETTING_KEYS.map((key) => {
      const def = SETTING_DEFS[key];
      const { value, source } = resolve(key);
      return {
        key,
        env: def.env,
        kind: def.kind,
        group: def.group,
        source,
        value: def.kind === 'secret' ? null : (value ?? null),
        set: value !== undefined,
        locked: source === 'env',
      };
    });

  return {
    /** The effective value, or undefined when nothing sets it. Typed per key by the callers. */
    get<K extends SettingKey>(key: K): Value | undefined {
      return resolve(key).value;
    },
    string(key: SettingKey): string | undefined {
      const v = resolve(key).value;
      return typeof v === 'string' ? v : undefined;
    },
    number(key: SettingKey): number {
      return Number(resolve(key).value);
    },
    bool(key: SettingKey): boolean {
      return resolve(key).value === true;
    },

    list,

    set(key: SettingKey, raw: Value | null): SettingView {
      const env = SETTING_DEFS[key].env;
      if (config.fromEnv.has(env)) {
        throw new ConflictException(
          `${env} is set in the environment. Remove it there to edit it here.`,
        );
      }
      if (raw === null || raw === '') {
        repo.remove(key);
      } else {
        const parsed = SETTING_DEFS[key].schema.safeParse(raw);
        if (!parsed.success) {
          throw new ValidationException({ where: `settings.${key}`, issues: parsed.error.issues });
        }
        const text = isSecret(key)
          ? encryptSecret(config.SESSION_SECRET, String(parsed.data))
          : JSON.stringify(parsed.data);
        repo.upsert(key, text, Date.now());
      }
      return list().find((s) => s.key === key)!;
    },
  };
});
