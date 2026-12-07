import { z } from 'zod';

export const healthSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  version: z.string(),
  /** One entry per health indicator, e.g. { disk: true, db: true }. */
  checks: z.record(z.string(), z.boolean()),
});
export type Health = z.infer<typeof healthSchema>;
