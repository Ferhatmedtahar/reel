import type { Project } from '@app/shared';
import type { Context } from 'hono';
import {
  defineProvider,
  ForbiddenException,
  RateLimitException,
  UnauthorizedException,
  type GuardFn,
} from '../../core/index.ts';
import { RateLimiter } from '../../common/rate-limiter.ts';
import { ProjectsService } from '../projects/projects.service.ts';

type ProjectContext = Context<{ Variables: { project: Project } }>;

/** Backends batch per request, so a busy API sends far more than a browser. Servers share IPs: per key only. */
export const ServerIngestLimits = defineProvider('ServerIngestLimits', () => ({
  perKey: new RateLimiter(30_000, 60_000),
}));

/**
 * The secret key must never run in a browser. Browsers always send `Origin` on a cross-origin POST, and
 * servers do not, so a request with one is refused before the key is even looked at.
 */
export const NoBrowserGuard = defineProvider<GuardFn>('NoBrowserGuard', () => (ctx) => {
  if (ctx.http.req.header('origin')) {
    throw new ForbiddenException(
      'The secret key is for servers only; use the public key in browsers',
    );
  }
});

/** `Authorization: Bearer sk_…`. Sets the request's project, like ProjectKeyGuard does for `pk_` keys. */
export const SecretKeyGuard = defineProvider<GuardFn>('SecretKeyGuard', (inject) => {
  const projects = inject(ProjectsService);
  return (ctx) => {
    const header = ctx.http.req.header('authorization') ?? '';
    const match = /^Bearer\s+(\S+)$/i.exec(header);
    const project = match ? projects.findBySecretKey(match[1]!) : undefined;
    if (!project) throw new UnauthorizedException('Unknown secret key');
    (ctx.http as ProjectContext).set('project', project);
  };
});

export const ServerKeyRateLimitGuard = defineProvider<GuardFn>(
  'ServerKeyRateLimitGuard',
  (inject) => {
    const { perKey } = inject(ServerIngestLimits);
    return (ctx) => {
      const project = (ctx.http as ProjectContext).get('project');
      const r = perKey.hit(project.id);
      if (!r.allowed) throw new RateLimitException(r.retryAfterSeconds);
    };
  },
);
