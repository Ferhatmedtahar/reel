/** The onboarding steps, and the rules for moving between them. Pure, so it is tested without a browser. */

export type Step = 'project' | 'install' | 'done';

export const STEPS: readonly { id: Step; label: string }[] = [
  { id: 'project', label: 'Project' },
  { id: 'install', label: 'Install' },
  { id: 'done', label: 'Done' },
];

/** How long the Install step waits for a first event before it shows troubleshooting tips. */
export const TROUBLESHOOT_AFTER_MS = 60_000;

const isStep = (value: string | null): value is Step => STEPS.some((s) => s.id === value);

/**
 * Reads `project` and `step`. No project → 'project'. Unknown or missing step with a project → 'install'.
 * 'done' or 'install' without a project → 'project'.
 */
export function readStep(params: URLSearchParams): { step: Step; projectId: string | null } {
  const projectId = params.get('project') || null;
  if (!projectId) return { step: 'project', projectId: null };
  const raw = params.get('step');
  return { step: isStep(raw) ? raw : 'install', projectId };
}

/** '/onboarding' for step 'project' with no id; otherwise '/onboarding?project=<encoded id>&step=<step>'. */
export function onboardingHref(projectId: string | null, step: Step): string {
  if (!projectId) return '/onboarding';
  return `/onboarding?project=${encodeURIComponent(projectId)}&step=${step}`;
}

/** Next is allowed on 'project' once a project exists, on 'install' once events arrive, never on 'done'. */
export function canGoNext(step: Step, s: { hasProject: boolean; receiving: boolean }): boolean {
  if (step === 'project') return s.hasProject;
  if (step === 'install') return s.receiving;
  return false;
}

/** The step before this one, or null on the first step. */
export function previousStep(step: Step): Step | null {
  const i = STEPS.findIndex((s) => s.id === step);
  return i > 0 ? (STEPS[i - 1]?.id ?? null) : null;
}

/** True when still waiting and at least TROUBLESHOOT_AFTER_MS has passed since `waitingSince`. */
export function showTroubleshooting(
  waitingSince: number,
  now: number,
  receiving: boolean,
): boolean {
  return !receiving && now - waitingSince >= TROUBLESHOOT_AFTER_MS;
}
