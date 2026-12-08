export const ERROR_CODES = [
  'bad_request',
  'validation_failed',
  'unauthorized',
  'forbidden',
  'not_found',
  'conflict',
  'rate_limited',
  'payload_too_large',
  'internal',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** Shape of every error response from the API. Only the exception filter produces it. */
export interface ApiError {
  error: { code: ErrorCode; message: string; details?: unknown };
}
