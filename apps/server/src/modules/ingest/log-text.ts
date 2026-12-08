import {
  LOG_LEVELS,
  LOG_MAX_ATTRS_BYTES,
  LOG_MAX_MESSAGE,
  scrubText,
  type LogLevel,
} from '@app/shared';

/** A log or console message as stored: scrubbed first, then cut, so a cut never reveals half a secret. */
export const logMessage = (message: string): string =>
  scrubText(message).slice(0, LOG_MAX_MESSAGE) || '(empty)';

export const logLevel = (v: unknown): LogLevel =>
  LOG_LEVELS.includes(v as LogLevel) ? (v as LogLevel) : 'info';

const MAX_ATTR_KEYS = 30;

/** Scalar attributes only, string values scrubbed. Too large as a whole → `{ _truncated: true }`. */
export function logAttrs(attrs: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(attrs).slice(0, MAX_ATTR_KEYS)) {
    if (typeof v === 'string') out[k] = scrubText(v).slice(0, 512);
    else if (typeof v === 'number' || typeof v === 'boolean' || v === null) out[k] = v;
  }
  return JSON.stringify(out).length > LOG_MAX_ATTRS_BYTES ? { _truncated: true } : out;
}
