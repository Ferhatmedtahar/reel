import { createHash } from 'node:crypto';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const URL_IN_TEXT = /\b[a-z][a-z0-9+.-]*:\/\/[^\s'")]+/gi;
const HEX = /\b0x[0-9a-f]+\b/gi;
const NUMBER = /\d+(?:\.\d+)?/g;

/** Messages differ by ids, numbers and urls; none of that makes it a different bug. */
export function normalizeMessage(message: string): string {
  return message
    .replace(URL_IN_TEXT, '<url>')
    .replace(UUID, '<uuid>')
    .replace(HEX, '<hex>')
    .replace(NUMBER, '<n>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

const NOT_APP_CODE =
  /node_modules|^(?:chrome|moz|safari|webkit)-extension:|<anonymous>|native code|^\[native|^native$|^eval$|^about:/i;
/** Bundlers put a content hash in file names: `app-3fA9xQ2b.js`. It changes every deploy. */
const CONTENT_HASH = /[-.][A-Za-z0-9_]{8,}(?=\.[a-z]+$)/;

/**
 * Up to three in-app frames as `function@file`, with no line or column (those move whenever code above
 * them changes). Understands the Chrome (`at fn (file:1:2)`) and Firefox/Safari (`fn@file:1:2`) shapes.
 */
export function inAppFrames(stack: string | null | undefined, limit = 3): string[] {
  const frames: string[] = [];
  for (const raw of (stack ?? '').split('\n')) {
    if (frames.length >= limit) break;
    const line = raw.trim();
    const chrome = /^at\s+(?:(.+?)\s+\()?(.+?):\d+(?::\d+)?\)?$/.exec(line);
    const gecko = /^(.*?)@(.+?):\d+(?::\d+)?$/.exec(line);
    const m = chrome ?? gecko;
    if (!m) continue;
    const named = (m[1] ?? '').trim();
    const location = m[2] ?? '';
    if (NOT_APP_CODE.test(named) || NOT_APP_CODE.test(location)) continue;
    const fn = named || '<anonymous>';
    let file = location;
    try {
      file = new URL(location).pathname;
    } catch {
      // already a path
    }
    frames.push(`${fn}@${file.replace(CONTENT_HASH, '')}`);
  }
  return frames;
}

/** sha1(error type + normalized message + first three in-app frames), as the brief specifies. */
export function fingerprint(name: string, message: string, stack?: string | null): string {
  const input = [name, normalizeMessage(message), ...inAppFrames(stack)].join('\n');
  return createHash('sha1').update(input).digest('hex');
}
