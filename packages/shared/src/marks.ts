import { z } from 'zod';

/** A note pinned to a moment of a replay. `offsetMs` counts from the first replay event, not session start. */
export const createMarkBodySchema = z.object({
  offsetMs: z.number().int().min(0).max(86_400_000),
  note: z.string().trim().min(1).max(1000),
});
export const updateMarkBodySchema = z.object({ note: z.string().trim().min(1).max(1000) });

export interface ReplayMark {
  id: string;
  sessionId: string;
  offsetMs: number;
  note: string;
  createdAt: number;
}
