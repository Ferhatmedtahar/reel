import { z } from 'zod';
import { pageQuerySchema } from './pagination.ts';

export const ISSUE_STATUSES = ['open', 'resolved', 'ignored'] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

export interface Issue {
  id: string;
  projectId: string;
  title: string;
  status: IssueStatus;
  firstSeen: number;
  lastSeen: number;
  count: number;
  usersAffected: number;
}

export type ErrorSource = 'browser' | 'server';

export interface Occurrence {
  id: string;
  /** Null for a backend error that no browser session is linked to. */
  sessionId: string | null;
  source: ErrorSource;
  traceId: string | null;
  ts: number;
  route: string | null;
  message: string;
  stack: string | null;
  requestId: string | null;
}

export interface AlertSent {
  type: AlertType;
  channel: AlertChannel;
  status: DeliveryStatus;
  sentAt: number;
}

export interface IssueDetail extends Issue {
  /** The newest occurrence: its stack is the one worth reading first. */
  latest: Occurrence | null;
  alerts: AlertSent[];
}

/** `status` empty means all. Issues are filtered by when they were last seen. */
export const issueListQuerySchema = z
  .object({
    projectId: z.string().min(1).max(64),
    status: z.enum(ISSUE_STATUSES).optional(),
    from: z.coerce.number().int().nonnegative(),
    to: z.coerce.number().int().positive(),
  })
  .extend(pageQuerySchema.shape)
  .refine((v) => v.to > v.from, { message: 'Range must be positive', path: ['to'] });
export type IssueListQuery = z.infer<typeof issueListQuerySchema>;

export const updateIssueBodySchema = z.object({ status: z.enum(ISSUE_STATUSES) });
export type UpdateIssueBody = z.infer<typeof updateIssueBodySchema>;

// ---- alerts ----

export const ALERT_TYPES = ['new_issue', 'regression', 'spike', 'failing_requests'] as const;
export type AlertType = (typeof ALERT_TYPES)[number];
export const ALERT_CHANNELS = ['webhook', 'telegram'] as const;
export type AlertChannel = (typeof ALERT_CHANNELS)[number];
export type DeliveryStatus = 'pending' | 'sent' | 'failed' | 'rate_limited';

export interface AlertRule {
  id: string;
  projectId: string;
  type: AlertType;
  channel: AlertChannel;
  enabled: boolean;
  /** Numbers only: `cooldownMinutes`, and for spike `threshold` and `windowMinutes`. */
  config: Record<string, number>;
}

export interface AlertChannels {
  webhook: boolean;
  telegram: boolean;
}

export const updateAlertRuleBodySchema = z
  .object({
    enabled: z.boolean().optional(),
    config: z
      .record(z.string().max(32), z.number().finite().min(0).max(100_000))
      .refine((c) => Object.keys(c).length <= 8, 'Too many settings')
      .optional(),
  })
  .refine((b) => b.enabled !== undefined || b.config !== undefined, 'Nothing to update');
export type UpdateAlertRuleBody = z.infer<typeof updateAlertRuleBodySchema>;

export const alertProjectQuerySchema = z.object({ projectId: z.string().min(1).max(64) });

export interface AlertDelivery {
  id: string;
  ruleId: string;
  type: AlertType;
  channel: AlertChannel;
  issueId: string | null;
  status: DeliveryStatus;
  attempts: number;
  sentAt: number;
}
