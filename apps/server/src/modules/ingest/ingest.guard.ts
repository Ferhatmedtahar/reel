import { PROJECT_KEY_HEADER, type Project } from '@app/shared';
import type { Context } from 'hono';
import { clientKey } from '../../common/client-key.ts';
import { RateLimiter } from '../../common/rate-limiter.ts';
import { Config } from '../../config/config.ts';
import {
  defineProvider,
  ForbiddenException,
  RateLimitException,
  UnauthorizedException,
  type GuardFn,
} from '../../core/index.ts';
import { ProjectsService } from '../projects/projects.service.ts';

type ProjectContext = Context<{ Variables: { project: Project } }>;

/** The project that ProjectKeyGuard attached to this request. Only call it behind that guard. */
export function currentProject(http: Context): Project {
  const project = (http as ProjectContext).get('project');
  if (!project) throw new UnauthorizedException('Unknown project key');
  return project;
}

/** Ingest limits. A browser sends about 12 batches a minute, so these leave generous headroom. */
export const IngestLimits = defineProvider('IngestLimits', () => ({
  perIp: new RateLimiter(600, 60_000),
  perKey: new RateLimiter(6000, 60_000),
}));

/** Cheap check first, before any database work. IPs live in memory only. */
export const IngestIpRateLimitGuard = defineProvider<GuardFn>(
  'IngestIpRateLimitGuard',
  (inject) => {
    const { perIp } = inject(IngestLimits);
    const config = inject(Config);
    return (ctx) => {
      const r = perIp.hit(clientKey(ctx.http, config.TRUST_PROXY));
      if (!r.allowed) throw new RateLimitException(r.retryAfterSeconds);
    };
  },
);

/** `X-Project-Key` header, or `?key=` for sendBeacon (which cannot set headers). */
export const ProjectKeyGuard = defineProvider<GuardFn>('ProjectKeyGuard', (inject) => {
  const projects = inject(ProjectsService);
  return (ctx) => {
    const key = ctx.http.req.header(PROJECT_KEY_HEADER) ?? ctx.http.req.query('key');
    const project = key ? projects.findByPublicKey(key) : undefined;
    if (!project) throw new UnauthorizedException('Unknown project key');
    (ctx.http as ProjectContext).set('project', project);
  };
});

const normalizeOrigin = (o: string) => o.trim().toLowerCase().replace(/\/+$/, '');

/** CORS for the real request: echo the origin only when the project allows it. Empty list = any origin. */
export const IngestOriginGuard = defineProvider<GuardFn>('IngestOriginGuard', () => (ctx) => {
  const origin = ctx.http.req.header('origin');
  if (!origin) return; // not a browser cross-origin call (sendBeacon same-site, curl, server)
  const allowed = currentProject(ctx.http).allowedOrigins.map(normalizeOrigin);
  if (allowed.length > 0 && !allowed.includes(normalizeOrigin(origin))) {
    throw new ForbiddenException('Origin not allowed for this project');
  }
  ctx.http.header('Access-Control-Allow-Origin', origin);
  ctx.http.header('Vary', 'Origin');
  // Lets the SDK read Retry-After on a 429 and back off properly.
  ctx.http.header('Access-Control-Expose-Headers', 'retry-after');
});

export const IngestKeyRateLimitGuard = defineProvider<GuardFn>(
  'IngestKeyRateLimitGuard',
  (inject) => {
    const { perKey } = inject(IngestLimits);
    return (ctx) => {
      const r = perKey.hit(currentProject(ctx.http).id);
      if (!r.allowed) throw new RateLimitException(r.retryAfterSeconds);
    };
  },
);
