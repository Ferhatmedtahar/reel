import { z } from 'zod';

/**
 * Erase one person from one project. Give exactly one of `userId` (every visitor with that user id, across
 * devices) or `anonId` (one anonymous visitor). Sent as query parameters on `DELETE /api/privacy/people`.
 */
export const erasePersonQuerySchema = z
  .object({
    projectId: z.string().min(1).max(64),
    userId: z.string().min(1).max(256).optional(),
    anonId: z.string().min(1).max(256).optional(),
  })
  .refine((q) => Boolean(q.userId) !== Boolean(q.anonId), {
    message: 'Give exactly one of userId or anonId',
  });
export type ErasePersonQuery = z.infer<typeof erasePersonQuerySchema>;

/** `GET /api/privacy/audit`: the newest rows first. */
export const privacyAuditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

/** What an erase removed. Counts only: never the ids or the data itself. */
export interface EraseResult {
  visitors: number;
  sessions: number;
  events: number;
  requests: number;
  logs: number;
  errorOccurrences: number;
  replayChunks: number;
  replayFiles: number;
  /** Admin pins that pointed at the person. */
  pins: number;
}

/** What one retention run removed. */
export interface RetentionResult {
  events: number;
  requests: number;
  logs: number;
  errorOccurrences: number;
  sessions: number;
  visitors: number;
  issues: number;
  replayChunks: number;
  replayFiles: number;
}

/** Row in the privacy audit log. `subject` is a hash of the erased id, never the id. */
export interface PrivacyAuditRow {
  id: string;
  ts: number;
  kind: 'erase' | 'retention' | 'ai_tokens_revoked';
  actor: string;
  projectId: string | null;
  subject: string | null;
  counts: Record<string, number>;
}
