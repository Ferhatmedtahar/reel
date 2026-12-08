import { z } from 'zod';
import { pageQuerySchema } from './pagination.ts';

const MAX_RANGE_MS = 366 * 24 * 3600_000;

const validTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

/** Every analytics read is scoped to one project and one time range, in the viewer's time zone. */
export const rangeQuerySchema = z
  .object({
    projectId: z.string().min(1).max(64),
    from: z.coerce.number().int().nonnegative(),
    to: z.coerce.number().int().positive(),
    tz: z.string().max(64).refine(validTimeZone, 'Unknown time zone').default('UTC'),
  })
  .refine((v) => v.to > v.from && v.to - v.from <= MAX_RANGE_MS, {
    message: 'Range must be positive and at most 366 days',
    path: ['to'],
  });
export type RangeQuery = z.infer<typeof rangeQuerySchema>;

export const pagedRangeQuerySchema = z
  .object({
    projectId: z.string().min(1).max(64),
    from: z.coerce.number().int().nonnegative(),
    to: z.coerce.number().int().positive(),
  })
  .extend(pageQuerySchema.shape)
  .refine((v) => v.to > v.from, { message: 'Range must be positive', path: ['to'] });
export type PagedRangeQuery = z.infer<typeof pagedRangeQuerySchema>;

export interface OverviewTotals {
  users: number;
  sessions: number;
  pageviews: number;
  requests: number;
  errors: number;
  avgSessionMs: number;
}

export interface OverviewPoint {
  /** `YYYY-MM-DD` for day buckets, `YYYY-MM-DDTHH` for hour buckets, in the requested time zone. */
  key: string;
  sessions: number;
  pageviews: number;
}

export interface Overview {
  from: number;
  to: number;
  bucket: 'hour' | 'day';
  totals: OverviewTotals;
  series: OverviewPoint[];
}

export interface UserSummary {
  /** Id of this person's most recent visitor row. Use it for the detail routes. */
  id: string;
  userId: string | null;
  anonId: string;
  traits: Record<string, unknown>;
  firstSeen: number;
  lastSeen: number;
  sessions: number;
  pageviews: number;
  errors: number;
}

export interface UserDetail extends UserSummary {
  topRoutes: { route: string; views: number }[];
}

export interface SessionSummary {
  id: string;
  startedAt: number;
  durationMs: number;
  entryRoute: string | null;
  exitRoute: string | null;
  pageviews: number;
  clicks: number;
  errors: number;
  device: string | null;
  browser: string | null;
  os: string | null;
  flags: string[];
}

export const routesQuerySchema = z
  .object({
    projectId: z.string().min(1).max(64),
    from: z.coerce.number().int().nonnegative(),
    to: z.coerce.number().int().positive(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((v) => v.to > v.from, { message: 'Range must be positive', path: ['to'] });
export type RoutesQuery = z.infer<typeof routesQuerySchema>;

export interface RouteStat {
  route: string;
  views: number;
  uniques: number;
  /** Average time on page, from the pages that reported it. Null when none did. */
  avgTimeMs: number | null;
  /** Average deepest scroll, percent. Null when none reported. */
  avgScrollPct: number | null;
  errors: number;
  /** errors / views, 0 to 1. */
  errorRate: number;
  rageClicks: number;
  deadClicks: number;
}

export interface RouteFlow {
  from: string;
  to: string;
  count: number;
}

export interface RoutesReport {
  routes: RouteStat[];
  entries: { route: string; count: number }[];
  exits: { route: string; count: number }[];
  /** Page-to-page moves inside a session, most common first. Reloads of one page are not moves. */
  flow: RouteFlow[];
}
