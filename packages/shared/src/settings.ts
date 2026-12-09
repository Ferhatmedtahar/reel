import { z } from 'zod';

/**
 * Settings an admin can change in the dashboard without a restart. Each one can also come from an
 * environment variable; when it does, the variable wins and the dashboard shows the setting as locked.
 */
export const SETTING_DEFS = {
  alertWebhookUrl: {
    env: 'ALERT_WEBHOOK_URL',
    kind: 'secret',
    group: 'alerts',
    schema: z
      .string()
      .max(2048)
      .refine((v) => /^https?:\/\//i.test(v) && URL.canParse(v), 'Must be a full http(s) URL'),
  },
  telegramBotToken: {
    env: 'TELEGRAM_BOT_TOKEN',
    kind: 'secret',
    group: 'alerts',
    schema: z
      .string()
      .regex(/^\d{3,20}:[A-Za-z0-9_-]{20,100}$/, 'Looks wrong: expected 123456:ABC...'),
  },
  telegramChatId: {
    env: 'TELEGRAM_CHAT_ID',
    kind: 'text',
    group: 'alerts',
    schema: z
      .string()
      .regex(/^(-?\d{1,20}|@[A-Za-z0-9_]{4,64})$/, 'Use a number like -1001234 or @channel'),
  },
  retentionDaysEvents: {
    env: 'RETENTION_DAYS_EVENTS',
    kind: 'number',
    group: 'retention',
    schema: z.number().int().min(1).max(3650),
  },
  retentionDaysReplay: {
    env: 'RETENTION_DAYS_REPLAY',
    kind: 'number',
    group: 'retention',
    schema: z.number().int().min(1).max(3650),
  },
  ingestAllowBots: {
    env: 'INGEST_ALLOW_BOTS',
    kind: 'boolean',
    group: 'ingest',
    schema: z.boolean(),
  },
} as const;

export type SettingKey = keyof typeof SETTING_DEFS;
export const SETTING_KEYS = Object.keys(SETTING_DEFS) as SettingKey[];
export type SettingKind = (typeof SETTING_DEFS)[SettingKey]['kind'];
export type SettingGroup = (typeof SETTING_DEFS)[SettingKey]['group'];
/** `env`: locked by an environment variable. `dashboard`: saved here. `default`: nothing set. */
export type SettingSource = 'env' | 'dashboard' | 'default';

export interface SettingView {
  key: SettingKey;
  env: string;
  kind: SettingKind;
  group: SettingGroup;
  source: SettingSource;
  /** Secrets are never sent back: `value` is null and `set` tells whether one exists. */
  value: string | number | boolean | null;
  set: boolean;
  locked: boolean;
}

export const settingKeyParamsSchema = z.object({
  key: z.enum(SETTING_KEYS as [SettingKey, ...SettingKey[]]),
});
/** `null` removes the saved value, which returns the setting to its default. */
export const settingBodySchema = z.object({
  value: z.union([z.string().max(2048), z.number().finite(), z.boolean(), z.null()]),
});
export type SettingBody = z.infer<typeof settingBodySchema>;

export const testAlertBodySchema = z.object({ channel: z.enum(['webhook', 'telegram']) });
