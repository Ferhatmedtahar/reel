import type {
  AlertChannel,
  AlertChannels,
  AlertDelivery,
  AlertRule,
  AlertSent,
  AlertType,
  Issue,
  Page,
  PageQuery,
  UpdateAlertRuleBody,
} from '@app/shared';
import { RateLimiter } from '../../common/rate-limiter.ts';
import { newId } from '../../common/ids.ts';
import { MetricsProvider } from '../../common/metrics.ts';
import { LoggerProvider } from '../../common/logger.ts';
import { Config } from '../../config/config.ts';
import { BadRequestException, defineProvider, NotFoundException } from '../../core/index.ts';
import { ProjectsService } from '../projects/projects.service.ts';
import { AlertSenderProvider, AlertTiming, type AlertPayload } from './alert-sender.ts';
import { AlertsRepo, toRule, type RuleRow } from './alerts.repo.ts';

const MINUTE = 60_000;
const CHANNELS: AlertChannel[] = ['webhook', 'telegram'];

const DEFAULT_CONFIG: Record<AlertType, Record<string, number>> = {
  new_issue: { cooldownMinutes: 15 },
  regression: { cooldownMinutes: 15 },
  spike: { threshold: 10, windowMinutes: 5, cooldownMinutes: 15 },
  failing_requests: { minRequests: 20, failurePercent: 50, windowMinutes: 5, cooldownMinutes: 15 },
};

interface Subject {
  project: { id: string; name: string };
  issue: Issue | null;
  route: string | null;
  /** The session and moment of the error. The alert links to the replay at that moment. */
  session?: { id: string; ts: number };
}

/**
 * Errors link to the replay when the session is known. `at` is the error's server time; the player turns it
 * into an offset once it knows when the recording starts (a recording may still be arriving at alert time).
 */
function alertUrl(base: string, s: Subject): string {
  if (s.session) return `${base}/sessions/${encodeURIComponent(s.session.id)}?at=${s.session.ts}`;
  return s.issue ? `${base}/errors/${s.issue.id}` : `${base}/overview`;
}

export const AlertsService = defineProvider('AlertsService', (inject) => {
  const repo = inject(AlertsRepo);
  const sender = inject(AlertSenderProvider);
  const timing = inject(AlertTiming);
  const projects = inject(ProjectsService);
  const config = inject(Config);
  const logger = inject(LoggerProvider);
  const metrics = inject(MetricsProvider);

  /** A global brake: an outage that throws thousands of new issues must not flood the channels. */
  const globalLimit = new RateLimiter(20, 10 * MINUTE);
  const inFlight = new Set<Promise<void>>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let closing = false;
  /** Projects that received requests since the last scheduler tick. Checked in one pass, off the ingest path. */
  const requestsSeen = new Map<string, { id: string; name: string }>();

  const rulesFor = (projectId: string): RuleRow[] => {
    const existing = repo.rules(projectId);
    if (existing.length > 0) return existing;
    const now = Date.now();
    repo.insertRules(
      (Object.keys(DEFAULT_CONFIG) as AlertType[]).flatMap((type) =>
        CHANNELS.map((channel) => ({
          id: newId(),
          projectId,
          type,
          channel,
          config: DEFAULT_CONFIG[type]!,
          enabled: true,
          createdAt: now,
        })),
      ),
    );
    return repo.rules(projectId);
  };

  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      const t = setTimeout(() => {
        timers.delete(t);
        resolve();
      }, ms);
      timers.add(t);
    });

  /** Sends with up to three tries. Runs in the background: ingest never waits for it. */
  async function deliver(deliveryId: string, channel: AlertChannel, payload: AlertPayload) {
    const delays = [0, ...timing.retryDelaysMs];
    let detail: string | null = null;
    for (let attempt = 1; attempt <= delays.length; attempt++) {
      if (closing) return;
      if (delays[attempt - 1]) await wait(delays[attempt - 1]!);
      if (closing) return;
      try {
        await sender.send(channel, payload);
        repo.finishDelivery(deliveryId, 'sent', attempt, null);
        metrics.alerts.inc({ channel, result: 'sent' });
        return;
      } catch (e) {
        detail = e instanceof Error ? e.message.slice(0, 200) : 'send failed';
        repo.finishDelivery(deliveryId, 'pending', attempt, detail);
      }
    }
    repo.finishDelivery(deliveryId, 'failed', delays.length, detail);
    metrics.alerts.inc({ channel, result: 'failed' });
    logger.warn({ channel, detail }, 'alert delivery failed after retries');
  }

  function fire(rule: RuleRow, subject: Subject, text: string, event: AlertType) {
    if (!sender.configured()[rule.channel]) return;
    const now = Date.now();
    const cooldown = (rule.config.cooldownMinutes ?? 15) * MINUTE;
    const last = repo.lastDeliveryAt(rule.id, subject.issue?.id ?? null);
    if (last !== undefined && now - last < cooldown) return;

    const issueId = subject.issue?.id ?? null;
    if (!globalLimit.hit('global').allowed) {
      repo.insertDelivery({ ruleId: rule.id, issueId, sentAt: now, status: 'rate_limited' });
      return;
    }
    const deliveryId = repo.insertDelivery({
      ruleId: rule.id,
      issueId,
      sentAt: now,
      status: 'pending',
    });
    const base = config.PUBLIC_URL.replace(/\/+$/, '');
    const payload: AlertPayload = {
      event,
      project: subject.project,
      issue: subject.issue && {
        id: subject.issue.id,
        title: subject.issue.title,
        status: subject.issue.status,
        count: subject.issue.count,
        usersAffected: subject.issue.usersAffected,
        firstSeen: subject.issue.firstSeen,
        lastSeen: subject.issue.lastSeen,
      },
      route: subject.route,
      url: alertUrl(base, subject),
      text,
      sentAt: now,
    };
    payload.text = `${text}\n${payload.url}`;
    const job = deliver(deliveryId, rule.channel, payload)
      .catch((e: unknown) => logger.error({ err: e }, 'alert delivery crashed'))
      .finally(() => inFlight.delete(job));
    inFlight.add(job);
  }

  const describe = (s: Subject) =>
    `${s.issue?.title ?? ''}\nRoute: ${s.route ?? 'unknown'} · Occurrences: ${s.issue?.count ?? 0} · Users affected: ${s.issue?.usersAffected ?? 0}`;

  function evaluateFailingRequests(project: { id: string; name: string }): void {
    for (const rule of rulesFor(project.id)) {
      if (rule.type !== 'failing_requests' || !rule.enabled) continue;
      const windowMinutes = rule.config.windowMinutes ?? 5;
      const { total, failed } = repo.requestStats(project.id, Date.now() - windowMinutes * MINUTE);
      const percent = total === 0 ? 0 : (failed / total) * 100;
      if (
        total >= (rule.config.minRequests ?? 20) &&
        percent >= (rule.config.failurePercent ?? 50)
      ) {
        fire(
          rule,
          { project, issue: null, route: null },
          `Failing requests in ${project.name}: ${failed} of ${total} failed in the last ${windowMinutes} min (${Math.round(percent)}%)`,
          'failing_requests',
        );
      }
    }
  }

  return {
    channels(): AlertChannels {
      return sender.configured();
    },

    rules(projectId: string): AlertRule[] {
      projects.get(projectId);
      return rulesFor(projectId).map(toRule);
    },

    updateRule(id: string, body: UpdateAlertRuleBody): AlertRule {
      const rule = repo.ruleById(id);
      if (!rule) throw new NotFoundException('Alert rule not found');
      repo.updateRule(id, {
        ...(body.enabled === undefined ? {} : { enabled: body.enabled }),
        ...(body.config === undefined ? {} : { config: { ...rule.config, ...body.config } }),
      });
      return toRule(repo.ruleById(id)!);
    },

    /** Sends a clearly labelled sample so an admin can check a channel. Not recorded as a delivery. */
    async sendTest(channel: AlertChannel): Promise<{ ok: true }> {
      if (!sender.configured()[channel]) {
        throw new BadRequestException('That channel is not set up yet. Add it in Settings first.');
      }
      const base = config.PUBLIC_URL.replace(/\/+$/, '');
      const text = `Test alert from Replay. If you can read this, the ${channel} channel works.\n${base}/alerts`;
      try {
        await sender.send(channel, {
          event: 'new_issue',
          project: { id: 'test', name: 'Test' },
          issue: null,
          route: null,
          url: `${base}/alerts`,
          text,
          sentAt: Date.now(),
        });
      } catch (e) {
        const detail = e instanceof Error ? e.message.slice(0, 200) : 'send failed';
        throw new BadRequestException(`The ${channel} channel did not accept the test: ${detail}`);
      }
      return { ok: true };
    },

    deliveries(projectId: string, q: PageQuery): Page<AlertDelivery> {
      projects.get(projectId);
      return repo.deliveriesPage(projectId, q.cursor, q.limit);
    },

    forIssue(issueId: string): AlertSent[] {
      return repo.deliveriesForIssue(issueId);
    },

    /** A new issue appeared, or a resolved one came back. */
    notifyIssue(kind: 'new_issue' | 'regression', subject: Subject): void {
      if (subject.issue?.status === 'ignored') return;
      const title = kind === 'new_issue' ? 'New issue' : 'Regression (was resolved)';
      for (const rule of rulesFor(subject.project.id)) {
        if (rule.type === kind && rule.enabled) {
          fire(rule, subject, `${title} in ${subject.project.name}: ${describe(subject)}`, kind);
        }
      }
    },

    /** Called after each new occurrence. `countSince(minutes)` counts this issue's recent occurrences. */
    evaluateSpike(subject: Subject, countSince: (windowMinutes: number) => number): void {
      if (!subject.issue || subject.issue.status === 'ignored') return;
      for (const rule of rulesFor(subject.project.id)) {
        if (rule.type !== 'spike' || !rule.enabled) continue;
        const windowMinutes = rule.config.windowMinutes ?? 5;
        const n = countSince(windowMinutes);
        if (n >= (rule.config.threshold ?? 10)) {
          fire(
            rule,
            subject,
            `Spike in ${subject.project.name}: ${n} occurrences in ${windowMinutes} min\n${describe(subject)}`,
            'spike',
          );
        }
      }
    },

    /** Ingest calls this when a batch carried requests. Cheap: the check itself runs on the scheduler tick. */
    requestsArrived(project: { id: string; name: string }): void {
      requestsSeen.set(project.id, { id: project.id, name: project.name });
    },

    /** One scheduler tick: checks every project that received requests since the last tick. */
    checkPending(): number {
      const due = [...requestsSeen.values()];
      requestsSeen.clear();
      for (const project of due) {
        try {
          evaluateFailingRequests(project);
        } catch (err) {
          logger.error({ err, projectId: project.id }, 'failing requests check failed');
        }
      }
      return due.length;
    },

    /** Alert when too many recent requests failed. Runs from `checkPending`. */
    evaluateFailingRequests,

    /** Resolves when every alert already started has finished. For tests and graceful shutdown. */
    async idle(): Promise<void> {
      while (inFlight.size > 0) await Promise.all(inFlight);
    },

    onShutdown(): void {
      closing = true;
      for (const t of timers) clearTimeout(t);
    },
  };
});
