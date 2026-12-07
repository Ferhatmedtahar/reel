import {
  preferenceSchemas,
  PREFERENCE_KEYS,
  type PreferenceKey,
  type Preferences,
} from '@app/shared';
import { defineProvider, ValidationException } from '../../core/index.ts';
import { PreferencesRepo } from './preferences.repo.ts';

export const PreferencesService = defineProvider('PreferencesService', (inject) => {
  const repo = inject(PreferencesRepo);
  return {
    getAll(adminId: string): Preferences {
      const out: Record<string, unknown> = {};
      for (const { key, value } of repo.listForAdmin(adminId)) {
        // Ignore keys from a newer/older version instead of failing the whole page.
        if ((PREFERENCE_KEYS as string[]).includes(key)) out[key] = value;
      }
      return out as Preferences;
    },
    set(
      adminId: string,
      key: PreferenceKey,
      value: unknown,
    ): { key: PreferenceKey; value: unknown } {
      const parsed = preferenceSchemas[key].safeParse(value);
      if (!parsed.success) {
        throw new ValidationException({ where: `preferences.${key}`, issues: parsed.error.issues });
      }
      repo.upsert(adminId, key, parsed.data, Date.now());
      return { key, value: parsed.data };
    },
  };
});
