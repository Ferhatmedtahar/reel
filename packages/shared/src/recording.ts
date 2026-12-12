import { z } from 'zod';

/**
 * Per-project recording settings, edited in the dashboard and served to the browser SDK at `GET /v1/config`.
 * Every field has a default, so `recordingConfigSchema.parse({})` is the default configuration and an older
 * stored value keeps working when a field is added later.
 */
export const CONSOLE_LEVELS = ['error', 'warn', 'info', 'log', 'debug'] as const;
export type ConsoleLevel = (typeof CONSOLE_LEVELS)[number];

/** A URL pattern: matches when the page URL contains it. `*` stands for any characters. */
const pattern = z.string().trim().min(1).max(200);
const patterns = (max: number) => z.array(pattern).max(max).default([]);

export const recordingConfigSchema = z.object({
  /** Master switch. Off: no browser records anything for this project. */
  recordSessions: z.boolean().default(true),
  consoleLogs: z
    .object({
      enabled: z.boolean().default(true),
      levels: z.array(z.enum(CONSOLE_LEVELS)).max(5).default(['error', 'warn']),
    })
    .prefault({}),
  canvas: z
    .object({
      enabled: z.boolean().default(false),
      /** Snapshots per second of each canvas. */
      fps: z.number().int().min(1).max(12).default(4),
    })
    .prefault({}),
  conditions: z
    .object({
      /** Share of sessions recorded, 0 to 1. Decided once per session. */
      sampleRate: z.number().min(0).max(1).default(1),
      /** A session shorter than this is thrown away instead of uploaded. */
      minDurationSeconds: z.number().int().min(0).max(3600).default(0),
      /** When set, recording starts only on a matching URL (or event trigger). Empty: every page. */
      urlAllow: patterns(20),
      /** Never record on a matching URL. Applies on top of everything else. */
      urlBlock: patterns(50),
      /** Recording starts when `track(name)` fires with one of these names. */
      eventTriggers: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
      maxSessionMinutes: z.number().int().min(1).max(240).default(60),
    })
    .prefault({}),
  privacy: z
    .object({
      maskAllInputs: z.boolean().default(true),
      maskAllText: z.boolean().default(false),
      /** CSS selectors whose text is masked, on top of `[data-pt-mask]`. */
      maskSelectors: z.array(z.string().trim().min(1).max(200)).max(50).default([]),
      /** CSS selectors that are not recorded at all, on top of `[data-pt-block]`. */
      blockSelectors: z.array(z.string().trim().min(1).max(200)).max(50).default([]),
    })
    .prefault({}),
  network: z
    .object({
      /** Method, path, status and duration of fetch and XHR calls. */
      timings: z.boolean().default(true),
      /** Calls to matching URLs are not recorded at all. */
      ignoreUrls: patterns(50),
      /** Headers and bodies. Off by default: they can hold personal data. Auth headers are always removed. */
      headers: z.boolean().default(false),
      requestBody: z.boolean().default(false),
      responseBody: z.boolean().default(false),
    })
    .prefault({}),
  /** Days to keep this project's data. Empty means the server-wide setting applies. */
  retention: z
    .object({
      eventsDays: z.number().int().min(1).max(3650).nullable().default(null),
      replayDays: z.number().int().min(1).max(3650).nullable().default(null),
    })
    .prefault({}),
});

export type RecordingConfig = z.infer<typeof recordingConfigSchema>;
export const DEFAULT_RECORDING_CONFIG: RecordingConfig = recordingConfigSchema.parse({});

/**
 * Reads a stored value. Anything invalid falls back to the defaults field by field would be nicer, but one
 * bad field must never stop recording from loading, so an unreadable value becomes the default config.
 */
export function resolveRecordingConfig(stored: unknown): RecordingConfig {
  const parsed = recordingConfigSchema.safeParse(stored ?? {});
  return parsed.success ? parsed.data : DEFAULT_RECORDING_CONFIG;
}

export { ALWAYS_REDACTED_HEADERS, MAX_CAPTURED_BODY_BYTES } from './network-capture.ts';
