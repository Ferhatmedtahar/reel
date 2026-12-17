import { z } from 'zod';
import { defineProvider } from '../core/index.ts';

/** Optional env value: an empty string counts as not set (docker compose passes empty values through). */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), schema.optional());

const envSchema = z.object({
  PORT: z.coerce.number({ error: 'must be a number' }).int().min(1).max(65535).default(3000),
  DATA_DIR: z.string().min(1).default('/data'),
  PUBLIC_DIR: z.string().min(1).default('public'),
  PUBLIC_URL: z.url({
    error: (i) =>
      i.input === undefined
        ? 'is required'
        : 'must be a full URL like https://analytics.example.com',
  }),
  ADMIN_PASSWORD: z.string({ error: 'is required' }).min(8, 'must be at least 8 characters'),
  SESSION_SECRET: z.string({ error: 'is required' }).min(16, 'must be at least 16 characters'),
  ADMIN_EMAIL: z.string().min(1).default('admin@localhost'),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  /** Trust X-Forwarded-For for rate limiting. Only enable behind your own reverse proxy. */
  TRUST_PROXY: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  /** Ingest drops known bots and headless browsers. Turn this on for end-to-end tests. */
  INGEST_ALLOW_BOTS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  /**
   * Ingest answers 429 (with Retry-After) while the mean event-loop delay over the last second is above this,
   * so an overload slows the SDKs down instead of freezing the dashboard. 0 turns it off.
   */
  INGEST_SHED_LAG_MS: z.coerce.number().int().min(0).max(60_000).default(500),
  /** Alert channels. A channel with no setting is simply off. */
  ALERT_WEBHOOK_URL: optional(z.url({ error: 'must be a full URL' })),
  TELEGRAM_BOT_TOKEN: optional(z.string().min(1)),
  TELEGRAM_CHAT_ID: optional(z.string().min(1)),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  RETENTION_DAYS_EVENTS: z.coerce.number().int().min(1).default(90),
  RETENTION_DAYS_REPLAY: z.coerce.number().int().min(1).default(30),
  REPLAY_MAX_BYTES_PER_SESSION: z.coerce.number().int().min(1).default(10_485_760),
  /** Bearer token Prometheus sends to scrape `/metrics`. Unset: `/metrics` answers 404. */
  METRICS_TOKEN: optional(z.string().min(16, 'must be at least 16 characters')),
  /**
   * OTLP/HTTP push (logs and metrics) to any OpenTelemetry collector, Grafana Alloy, Grafana Cloud, Datadog...
   * Standard OpenTelemetry variable names. Unset endpoint: nothing is sent anywhere.
   */
  OTEL_EXPORTER_OTLP_ENDPOINT: optional(
    z.url({ error: 'must be a full URL like http://alloy:4318' }),
  ),
  /** `key=value,key2=value2`, e.g. `Authorization=Basic abc`. Values may be URL-encoded. */
  OTEL_EXPORTER_OTLP_HEADERS: optional(z.string().max(4096)),
  OTEL_SERVICE_NAME: z.string().min(1).max(100).default('replay'),
  /** Which signals to push. */
  OTLP_SIGNALS: z
    .string()
    .default('logs,metrics')
    .transform((v) => v.split(',').map((s) => s.trim()))
    .pipe(z.array(z.enum(['logs', 'metrics']))),
  /** Put your own user id on exported log records. Off: exported data names sessions, not people. */
  OTLP_INCLUDE_USER_ID: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  /**
   * The dashboard assistant sends project data to Google Gemini, so it stays off until an admin turns it on
   * (here or in Settings) and sets a key.
   */
  ASSISTANT_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  GEMINI_API_KEY: optional(z.string().min(20).max(200)),
  /**
   * Claude key for the assistant. A name of its own, so a key exported for other tools (ANTHROPIC_API_KEY) is
   * never picked up by accident.
   */
  ASSISTANT_ANTHROPIC_API_KEY: optional(z.string().min(20).max(300)),
  /**
   * Models the admin may pick, comma separated. Only models whose provider has a key are offered; the first
   * of those is the default. `claude-*` ids use Anthropic, the rest Gemini.
   */
  ASSISTANT_MODELS: z
    .string()
    .max(500)
    .default('gemini-3.1-flash-lite,gemini-3-flash-preview,claude-sonnet-5-5,claude-opus-5-5'),
  /** Turns the MCP endpoint and its OAuth server off entirely. */
  MCP_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
});

export type AppConfig = z.infer<typeof envSchema> & {
  /** Names of the variables the operator actually set. Those settings are locked in the dashboard. */
  fromEnv: ReadonlySet<string>;
};

export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid environment:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ConfigError';
  }
}

/** Pure: validates an env object. Throws ConfigError with one readable line per problem. */
export function loadConfig(env: Record<string, string | undefined>): AppConfig {
  const result = envSchema.safeParse(env);
  if (result.success) {
    const fromEnv = new Set(
      Object.entries(env)
        .filter(([, v]) => v !== undefined && v !== '')
        .map(([k]) => k),
    );
    return { ...result.data, fromEnv };
  }
  throw new ConfigError(
    result.error.issues.map((i) => `${i.path.join('.') || 'env'}: ${i.message}`),
  );
}

export const Config = defineProvider('Config', () => loadConfig(process.env));
