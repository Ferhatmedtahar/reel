import { z } from 'zod';

export const loginBodySchema = z.object({ password: z.string().min(1).max(256) });
export type LoginBody = z.infer<typeof loginBodySchema>;

export interface AdminMe {
  id: string;
  email: string;
}
