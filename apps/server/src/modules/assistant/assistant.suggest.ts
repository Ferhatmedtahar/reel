import type { AssistantSuggestion, AssistantSuggestions, Issue, OverviewTotals } from '@app/shared';

const DAY = 86_400_000;

export interface SuggestReads {
  totals(from: number, to: number): OverviewTotals;
  /** Open issues seen in the window, newest first. */
  openIssues(from: number, to: number): Issue[];
  /** How many sessions in the window had an error (capped by the reader). */
  sessionsWithErrors(from: number, to: number): number;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const cut = (s: string, n = 70) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * The empty chat page: a headline and up to 4 prompts built from the last 24 hours, without calling a model.
 * Pure, so it is tested with plain numbers.
 */
export function buildSuggestions(reads: SuggestReads, now: number): AssistantSuggestions {
  const from = now - DAY;
  const today = reads.totals(from, now);
  const yesterday = reads.totals(from - DAY, from);
  const issues = reads.openIssues(from, now);
  const fresh = issues.filter((i) => i.firstSeen >= from);
  const busiest = [...issues].sort((a, b) => b.count - a.count)[0];
  const withErrors = reads.sessionsWithErrors(from, now);

  const alerts: AssistantSuggestion[] = [];
  const headlines: string[] = [];

  if (fresh.length > 0) {
    headlines.push(`${plural(fresh.length, 'new error')} since yesterday`);
    alerts.push({
      label: `Investigate ${plural(fresh.length, 'new error')}`,
      prompt:
        fresh.length === 1
          ? `A new error appeared in the last 24 hours: "${cut(fresh[0]!.title, 120)}". What causes it, who is affected, and how do I fix it?`
          : `${fresh.length} new errors appeared in the last 24 hours. Which ones matter most, what causes them, and how do I fix them?`,
      tone: 'alert',
    });
  }

  if (busiest && busiest !== fresh[0]) {
    alerts.push({
      label: `Why "${cut(busiest.title, 40)}" keeps happening`,
      prompt: `The issue "${cut(busiest.title, 120)}" happened ${busiest.count} times recently. Walk me through what users were doing when it happened and how to fix it.`,
      tone: 'alert',
    });
  }

  const spike = today.errors >= 10 && today.errors >= yesterday.errors * 1.5;
  if (spike) {
    const change =
      yesterday.errors === 0
        ? ''
        : ` (+${Math.round((today.errors / yesterday.errors - 1) * 100)}%)`;
    headlines.push(`errors are up${change}`);
    alerts.push({
      label: 'Find out why errors are up',
      prompt: `Errors went from ${yesterday.errors} to ${today.errors} in the last 24 hours. What changed, and where?`,
      tone: 'alert',
    });
  }

  if (withErrors > 0 && alerts.length < 3) {
    alerts.push({
      label: `Watch what ${plural(withErrors, 'visitor')} hit`,
      prompt: `${plural(withErrors, 'session')} in the last 24 hours had an error. Summarise what those people experienced and where they gave up.`,
      tone: 'alert',
    });
  }

  const general: AssistantSuggestion[] = [
    {
      label: 'Summarise the last 7 days',
      prompt: 'Summarise the last 7 days: traffic, top pages, errors and anything unusual.',
      tone: 'info',
    },
    {
      label: 'Where do people get stuck?',
      prompt:
        'Where do people get stuck or frustrated on the site? Look at rage clicks, dead clicks and failed requests.',
      tone: 'info',
    },
    {
      label: 'Which requests fail most?',
      prompt:
        'Which API requests fail most often this week, and what do the failures have in common?',
      tone: 'info',
    },
  ];

  const attention = alerts.length > 0;
  let headline: string;
  if (headlines.length > 0) {
    const text = headlines.join(' and ');
    headline = `${text[0]!.toUpperCase()}${text.slice(1)}. Let's investigate?`;
  } else if (attention) {
    headline = 'A few things are worth a look.';
  } else if (today.sessions === 0) {
    headline = 'No visits in the last 24 hours. What do you want to know?';
  } else {
    headline = `All quiet: ${plural(today.sessions, 'session')} and no new errors today. What do you want to know?`;
  }

  return { headline, attention, suggestions: [...alerts, ...general].slice(0, 4) };
}
