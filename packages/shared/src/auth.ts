import { z } from 'zod';

export const loginBodySchema = z.object({ password: z.string().min(1).max(256) });
export type LoginBody = z.infer<typeof loginBodySchema>;

export interface AdminMe {
  id: string;
  email: string;
}

/** Mutating requests must send this header. A cross-site form cannot, which is the CSRF defence. */
export const CSRF_HEADER = 'x-requested-with';
export const CSRF_VALUE = 'fetch';
