import { privacyAuditQuerySchema, erasePersonQuerySchema } from '@app/shared';
import { BadRequestException, defineController } from '../../core/index.ts';
import { AuthGuard, CsrfGuard, currentAdmin } from '../auth/auth.guard.ts';
import { PrivacyService } from './privacy.service.ts';
import { RetentionJob } from './retention.job.ts';

export const PrivacyController = defineController(
  '/api/privacy',
  { guards: [AuthGuard, CsrfGuard] },
  ({ inject, route }) => {
    const privacy = inject(PrivacyService);
    // Injected so the timer starts at boot, not on first request.
    inject(RetentionJob);
    return [
      route.delete(
        '/people',
        ({ http, query }) => {
          // A destructive call must be unambiguous: the validator keeps the first of a repeated parameter,
          // which would silently pick one person out of `userId=a&userId=b`.
          for (const key of ['projectId', 'userId', 'anonId']) {
            if ((http.req.queries(key)?.length ?? 0) > 1) {
              throw new BadRequestException(`Give ${key} only once`);
            }
          }
          return privacy.erasePerson(query, currentAdmin(http).email);
        },
        { schemas: { query: erasePersonQuerySchema } },
      ),
      route.get('/audit', ({ query }) => privacy.listAudit(query.limit), {
        schemas: { query: privacyAuditQuerySchema },
      }),
    ];
  },
);
