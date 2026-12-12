import { scrubText } from './scrub.ts';

/** Longest a captured body may be. Longer ones are cut. */
export const MAX_CAPTURED_BODY_BYTES = 4096;
const MAX_HEADERS = 30;
const MAX_HEADER_VALUE = 200;

/** Headers that are never stored, whatever the project settings say. */
export const ALWAYS_REDACTED_HEADERS = [
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-auth-token',
  'x-csrf-token',
  'x-xsrf-token',
] as const;

/** A header or field whose name says it holds a credential. */
const SENSITIVE_NAME =
  /pass(word|wd)?|secret|token|auth|api[-_]?key|cookie|session|credential|cvv|cvc|ssn/i;

/** Keeps a safe copy of headers: names lowercased, credentials replaced, a sane count and length. */
export function cleanHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [rawName, value] of Object.entries(headers).slice(0, MAX_HEADERS)) {
    const name = rawName.toLowerCase().slice(0, 100);
    const hidden =
      (ALWAYS_REDACTED_HEADERS as readonly string[]).includes(name) || SENSITIVE_NAME.test(name);
    out[name] = hidden ? '[redacted]' : scrubText(String(value)).slice(0, MAX_HEADER_VALUE);
  }
  return out;
}

function redactValue(value: unknown, depth: number): unknown {
  if (depth > 6) return '[deep]';
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redactValue(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value).slice(0, 100)) {
      out[k] = SENSITIVE_NAME.test(k) ? '[redacted]' : redactValue(v, depth + 1);
    }
    return out;
  }
  return typeof value === 'string' ? scrubText(value) : value;
}

/**
 * Keeps a safe copy of a body. JSON has its credential fields replaced, then every string is scrubbed
 * (emails, long numbers, keys); other text is scrubbed as a whole. The result is cut to the size limit.
 */
export function cleanBody(text: string): string {
  const head = text.slice(0, MAX_CAPTURED_BODY_BYTES * 4);
  let out: string;
  try {
    out = JSON.stringify(redactValue(JSON.parse(head), 0));
  } catch {
    out = scrubText(head);
  }
  return out.length > MAX_CAPTURED_BODY_BYTES ? `${out.slice(0, MAX_CAPTURED_BODY_BYTES)}…` : out;
}
