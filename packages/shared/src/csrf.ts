// Kept apart from the zod schemas: the dashboard's first load needs these two strings, not a validation library.

/** Mutating requests must send this header. A cross-site form cannot, which is the CSRF defence. */
export const CSRF_HEADER = 'x-requested-with';
export const CSRF_VALUE = 'fetch';
