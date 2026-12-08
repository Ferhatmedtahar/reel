const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** Card numbers, phone numbers, account numbers: long digit runs, with optional spaces or dashes. */
const LONG_NUMBER = /\b\d(?:[ -]?\d){12,18}\b/g;
const SECRET =
  /\b(?:sk|pk|pat)_[A-Za-z0-9_-]{8,}|\bBearer\s+[A-Za-z0-9._~+/=-]{8,}|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g;

/**
 * Removes what should never be stored from free text (log messages, console output): emails, long
 * numbers and credentials. Applied on the server, so an old or hostile client cannot skip it.
 */
export function scrubText(text: string): string {
  return text
    .replace(SECRET, '[secret]')
    .replace(EMAIL, '[email]')
    .replace(LONG_NUMBER, '[number]');
}
