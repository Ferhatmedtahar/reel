import { describe, expect, it } from 'vite-plus/test';
import {
  canGoNext,
  onboardingHref,
  previousStep,
  readStep,
  showTroubleshooting,
  STEPS,
  TROUBLESHOOT_AFTER_MS,
} from './onboarding-model.ts';

const params = (s: string) => new URLSearchParams(s);

describe('steps', () => {
  it('lists project, install and done in order', () => {
    expect(STEPS).toEqual([
      { id: 'project', label: 'Project' },
      { id: 'install', label: 'Install' },
      { id: 'done', label: 'Done' },
    ]);
  });
});

describe('readStep', () => {
  it('starts on the project step with no params', () => {
    expect(readStep(params(''))).toEqual({ step: 'project', projectId: null });
  });

  it('goes to install when only a project is given', () => {
    expect(readStep(params('project=a'))).toEqual({ step: 'install', projectId: 'a' });
  });

  it('reads the done step with a project', () => {
    expect(readStep(params('project=a&step=done'))).toEqual({ step: 'done', projectId: 'a' });
  });

  it('reads the project step with a project', () => {
    expect(readStep(params('project=a&step=project'))).toEqual({
      step: 'project',
      projectId: 'a',
    });
  });

  it('falls back to the project step when done or install has no project', () => {
    expect(readStep(params('step=done'))).toEqual({ step: 'project', projectId: null });
    expect(readStep(params('step=install'))).toEqual({ step: 'project', projectId: null });
  });

  it('treats an unknown step with a project as install', () => {
    expect(readStep(params('project=a&step=bogus'))).toEqual({ step: 'install', projectId: 'a' });
  });
});

describe('onboardingHref', () => {
  it('is the bare path for the first step without a project', () => {
    expect(onboardingHref(null, 'project')).toBe('/onboarding');
  });

  it('encodes the project id and names the step', () => {
    expect(onboardingHref('a b', 'install')).toBe('/onboarding?project=a%20b&step=install');
  });

  it('round-trips through readStep', () => {
    const href = onboardingHref('p&1', 'done');
    expect(readStep(new URL(href, 'http://x').searchParams)).toEqual({
      step: 'done',
      projectId: 'p&1',
    });
  });
});

describe('canGoNext', () => {
  it('allows next on project once a project exists', () => {
    expect(canGoNext('project', { hasProject: true, receiving: false })).toBe(true);
    expect(canGoNext('project', { hasProject: false, receiving: false })).toBe(false);
  });

  it('allows next on install only once events arrive', () => {
    expect(canGoNext('install', { hasProject: true, receiving: true })).toBe(true);
    expect(canGoNext('install', { hasProject: true, receiving: false })).toBe(false);
  });

  it('never allows next on done', () => {
    expect(canGoNext('done', { hasProject: true, receiving: true })).toBe(false);
  });
});

describe('previousStep', () => {
  it('walks back one step', () => {
    expect(previousStep('project')).toBeNull();
    expect(previousStep('install')).toBe('project');
    expect(previousStep('done')).toBe('install');
  });
});

describe('showTroubleshooting', () => {
  it('waits a full minute before showing tips', () => {
    expect(TROUBLESHOOT_AFTER_MS).toBe(60_000);
    expect(showTroubleshooting(0, 59_999, false)).toBe(false);
    expect(showTroubleshooting(0, 60_000, false)).toBe(true);
  });

  it('hides tips once events arrive', () => {
    expect(showTroubleshooting(0, 120_000, true)).toBe(false);
  });
});
