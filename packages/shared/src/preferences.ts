import { z } from 'zod';
import { ACCENT_IDS, type AccentId } from './accent.ts';

const tableState = z.object({
  columns: z.array(z.string().max(64)).max(50),
  sort: z.object({ by: z.string().max(64), dir: z.enum(['asc', 'desc']) }).optional(),
});

/** Every saved dashboard preference, per admin. The key is the contract; unknown keys are rejected. */
export const preferenceSchemas = {
  theme: z.enum(['system', 'light', 'dark']),
  default_range: z.enum(['24h', '7d', '30d', '90d']),
  table_columns: z.record(z.string().max(64), tableState),
  anonymize_view: z.boolean(),
  sidebar: z.enum(['expanded', 'collapsed']),
  accent: z.enum(ACCENT_IDS as [AccentId, ...AccentId[]]),
} as const;

export const PREFERENCE_KEYS = Object.keys(preferenceSchemas) as PreferenceKey[];
export type PreferenceKey = keyof typeof preferenceSchemas;
export type PreferenceValue<K extends PreferenceKey> = z.infer<(typeof preferenceSchemas)[K]>;
export type Preferences = { [K in PreferenceKey]?: PreferenceValue<K> };

export const preferenceKeyParamsSchema = z.object({
  key: z.enum(Object.keys(preferenceSchemas) as [PreferenceKey, ...PreferenceKey[]]),
});
export const preferenceBodySchema = z.object({ value: z.unknown() });
