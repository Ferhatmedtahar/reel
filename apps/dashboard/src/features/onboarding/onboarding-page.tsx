import type { CreatedProject, Project } from '@app/shared';
import { Field } from '@base-ui/react/field';
import { IconArrowLeft, IconArrowRight, IconCircleCheck } from '@tabler/icons-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { formatDateTime } from '../../shared/format.ts';
import { useScope } from '../../shared/state/scope.ts';
import { Button } from '../../shared/ui/button.tsx';
import { CopyBlock } from '../../shared/ui/copy-block.tsx';
import { Logo } from '../../shared/ui/logo.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import { useCreateProject } from '../projects/api.ts';
import { FrameworkChips } from '../projects/frameworks.tsx';
import { InstallBadge, setupCommand, useInstallStatus } from '../projects/install-panel.tsx';
import { InstallSnippet } from '../projects/install-snippet.tsx';
import { KeyRow } from '../projects/key-row.tsx';
import { useProjectList } from '../scope/project-gate.tsx';
import {
  canGoNext,
  onboardingHref,
  previousStep,
  readStep,
  showTroubleshooting,
  STEPS,
  type Step,
} from './onboarding-model.ts';

function Frame({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-dvh bg-surface px-4 py-10 text-ink">
      <div className="flex justify-center">
        <Logo />
      </div>
      <div className="mx-auto mt-10 w-[min(44rem,calc(100vw-2rem))] rounded-2xl border border-line bg-raised p-8 shadow-popup">
        {children}
      </div>
    </main>
  );
}

function Stepper({ step }: { step: Step }) {
  const current = STEPS.findIndex((s) => s.id === step);
  return (
    <ol aria-label="Setup steps" className="flex flex-wrap items-center gap-2 text-sm">
      {STEPS.map((s, i) => (
        <li
          key={s.id}
          aria-current={i === current ? 'step' : undefined}
          className={`flex items-center gap-2 ${i === current ? 'font-medium text-ink' : 'text-muted'}`}
        >
          {i > 0 ? <span aria-hidden="true" className="h-px w-6 bg-line" /> : null}
          <span
            aria-hidden="true"
            className={`flex size-6 items-center justify-center rounded-full border text-xs ${i === current ? 'border-accent bg-accent-soft text-accent-ink' : i < current ? 'border-accent text-accent-ink' : 'border-line'}`}
          >
            {i + 1}
          </span>
          {s.label}
        </li>
      ))}
    </ol>
  );
}

/** The step heading. It takes focus when the step changes, so keyboard and screen reader users hear it. */
function StepHeading({ children, focus }: { children: ReactNode; focus: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);
  return (
    <h2 ref={ref} tabIndex={-1} className="text-lg font-semibold outline-none">
      {children}
    </h2>
  );
}

function CreateProjectForm({ onCreated }: { onCreated: (p: CreatedProject) => void }) {
  const [name, setName] = useState('');
  const create = useCreateProject();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    create.mutate(
      { name },
      {
        onSuccess: (p) => {
          onCreated(p);
          // The secret key lives only in the page's state, not in the mutation cache.
          create.reset();
        },
      },
    );
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field.Root invalid={create.isError} className="flex flex-col gap-2">
        <Field.Label className="text-sm font-medium">Name your project</Field.Label>
        <Field.Control
          autoFocus
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          placeholder="My website"
          className="field h-10 px-3 text-sm placeholder:text-muted"
        />
        {create.isError ? (
          <p role="alert" className="text-sm text-accent-ink">
            {create.error.message}
          </p>
        ) : null}
      </Field.Root>
      <div>
        <Button type="submit" variant="primary" disabled={create.isPending || !name.trim()}>
          {create.isPending ? 'Creating…' : 'Create project'}
        </Button>
      </div>
    </form>
  );
}

function ProjectDetails({ project, secretKey }: { project: Project; secretKey: string | null }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">
        <span className="font-medium text-ink">{project.name}</span> is ready.
      </p>
      <KeyRow
        label="Public key"
        value={project.publicKey}
        hint="Goes in the script tag on your site."
      />
      {secretKey ? (
        <KeyRow
          label="Secret key"
          value={secretKey}
          hint="Copy it now. It is stored hashed and cannot be shown again. For server-side use only."
        />
      ) : (
        <p className="text-xs text-muted">
          The secret key was shown once. If you lost it, create a new one in Projects.
        </p>
      )}
    </div>
  );
}

type Way = 'command' | 'manual';

const WAYS: { id: Way; label: string }[] = [
  { id: 'command', label: 'Run the setup command' },
  { id: 'manual', label: 'Set up manually' },
];

function InstallStep({ project, receiving }: { project: Project; receiving: boolean }) {
  const [way, setWay] = useState<Way>('command');
  const [waitingSince] = useState(() => Date.now());
  const [now, setNow] = useState(waitingSince);

  useEffect(() => {
    if (receiving) return;
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, [receiving]);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">
        Run this in your site's folder. It finds your framework, adds the script and lists every
        change.
      </p>
      <FrameworkChips />
      <div role="radiogroup" aria-label="How to install" className="flex flex-wrap gap-1.5">
        {WAYS.map((w) => (
          <button
            key={w.id}
            type="button"
            role="radio"
            aria-checked={way === w.id}
            onClick={() => setWay(w.id)}
            className={`rounded-md border px-2.5 py-1 text-xs font-medium ${way === w.id ? 'bg-accent-soft text-accent-ink' : 'text-muted hover:text-ink'}`}
          >
            {w.label}
          </button>
        ))}
      </div>
      {way === 'command' ? (
        <div className="flex flex-col gap-2">
          <CopyBlock
            label="Setup command"
            text={setupCommand(window.location.origin, project.publicKey)}
          />
          <p className="text-xs text-muted">
            Needs Node 18 or newer. Commit the changes when you are happy with them.
          </p>
        </div>
      ) : (
        <InstallSnippet publicKey={project.publicKey} />
      )}
      {showTroubleshooting(waitingSince, now, receiving) ? (
        <div className="rounded-lg border border-line bg-sunken px-4 py-3 text-sm text-muted">
          <p className="font-medium text-ink">Not seeing events?</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Open your site in a new tab and click around.</li>
            <li>Restart the dev server so it reads the new env values.</li>
            {project.allowedOrigins.length > 0 ? (
              <li>
                This project only accepts some origins. Add your site's address in{' '}
                <Link to="/projects" className="text-accent-ink hover:underline">
                  Projects
                </Link>
                .
              </li>
            ) : null}
            <li>A content blocker can stop the script. Try with it turned off.</li>
            <li>
              Add <code className="font-mono text-xs">data-debug="true"</code> to the script tag (or{' '}
              <code className="font-mono text-xs">debug: true</code> in{' '}
              <code className="font-mono text-xs">init</code>) to see what the SDK does in the
              browser console.
            </li>
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function DoneStep({ lastEventAt }: { lastEventAt: number | null }) {
  if (!lastEventAt) {
    return (
      <p className="text-sm text-muted">No events yet. Go back to Install and finish the setup.</p>
    );
  }
  return (
    <div className="flex flex-col items-center gap-3 py-4 text-center">
      <IconCircleCheck size={36} stroke={1.5} aria-hidden="true" className="text-accent" />
      <p className="text-sm text-muted">Received {formatDateTime(lastEventAt)}.</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link
          to="/sessions"
          className="btn btn-primary inline-flex h-9 items-center rounded-lg border px-3.5 text-sm font-medium"
        >
          View sessions
        </Link>
        <Link
          to="/overview"
          className="btn btn-quiet inline-flex h-9 items-center rounded-lg border px-3.5 text-sm font-medium"
        >
          Go to overview
        </Link>
      </div>
    </div>
  );
}

const HEADINGS: Record<Step, string> = {
  project: 'Create your project',
  install: 'Install with one command',
  done: 'Your first event arrived',
};

/**
 * `/onboarding`: a full-page setup guide, Project → Install → Done. The step and project id live in the URL;
 * the one-time secret key lives only in this component's state, so a reload drops it.
 */
export function OnboardingPage() {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const { step, projectId } = readStep(search);
  const { query, list } = useProjectList();
  const setProjectId = useScope((s) => s.setProjectId);
  const [created, setCreated] = useState<CreatedProject | null>(null);

  // Focus the heading after the user moves, not on first render.
  const [moved, setMoved] = useState(false);

  const project: Project | null =
    (created && created.id === projectId ? created : null) ??
    list.find((p) => p.id === projectId) ??
    null;

  // The project may be on a later page of the list: load more until it is found or there is none left.
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const searching = !!projectId && !project && hasNextPage;
  useEffect(() => {
    if (searching && !isFetchingNextPage) void fetchNextPage();
  }, [searching, isFetchingNextPage, fetchNextPage]);

  useEffect(() => {
    if (project) setProjectId(project.id);
  }, [project, setProjectId]);

  const status = useInstallStatus(project?.id ?? '', !!project);
  const lastEventAt = project ? (status.data?.lastEventAt ?? null) : null;
  const receiving = !!lastEventAt;

  const go = (to: Step) => {
    setMoved(true);
    return navigate(onboardingHref(projectId, to));
  };

  if (query.isPending || (projectId && !project && (searching || query.isFetching))) {
    return (
      <Frame>
        <div role="status" aria-busy="true" aria-label="Loading" className="flex flex-col gap-4">
          <div className="h-6 w-1/3 animate-pulse rounded bg-sunken" />
          <div className="h-4 w-2/3 animate-pulse rounded bg-sunken" />
          <div className="h-32 animate-pulse rounded-lg bg-sunken" />
        </div>
      </Frame>
    );
  }
  if (query.isError) {
    return (
      <Frame>
        <StateView
          tone="error"
          title="Could not load your projects"
          description={query.error.message}
          action={
            <Button variant="primary" onClick={() => void query.refetch()}>
              Try again
            </Button>
          }
        />
      </Frame>
    );
  }
  if (projectId && !project) {
    return (
      <Frame>
        <StateView
          tone="error"
          title="That project was not found"
          description="It may have been deleted, or the link is wrong."
          action={
            <Link to="/onboarding" className="text-sm font-medium text-accent-ink hover:underline">
              Start the setup again
            </Link>
          }
        />
      </Frame>
    );
  }

  const back = previousStep(step);
  const nextAllowed = canGoNext(step, { hasProject: !!project, receiving });
  const showSkip = step !== 'done' && !!project;
  const showNext = step !== 'done';

  return (
    <Frame>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-xl font-semibold tracking-tight">Set up Reel</h1>
            {project ? <InstallBadge projectId={project.id} /> : null}
          </div>
          <Stepper step={step} />
        </div>

        <section className="flex flex-col gap-4">
          <StepHeading key={`${step}:${project?.id ?? ''}`} focus={moved}>
            {step === 'done' && !receiving ? 'Waiting for the first event' : HEADINGS[step]}
          </StepHeading>
          {step === 'project' ? (
            project ? (
              <ProjectDetails
                project={project}
                secretKey={created?.id === project.id ? created.secretKey : null}
              />
            ) : (
              <CreateProjectForm
                onCreated={(p) => {
                  setCreated(p);
                  setProjectId(p.id);
                  setMoved(true);
                  void navigate(onboardingHref(p.id, 'project'), { replace: true });
                }}
              />
            )
          ) : null}
          {step === 'install' && project ? (
            <InstallStep project={project} receiving={receiving} />
          ) : null}
          {step === 'done' ? <DoneStep lastEventAt={lastEventAt} /> : null}
        </section>

        <div className="flex items-center justify-between gap-2 border-t border-line pt-5">
          <div>
            {back ? (
              <Button variant="quiet" onClick={() => void go(back)}>
                <IconArrowLeft size={16} stroke={1.75} aria-hidden="true" />
                Back
              </Button>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {showSkip ? (
              <Button variant="quiet" onClick={() => void navigate('/overview')}>
                Skip for now
              </Button>
            ) : null}
            {showNext ? (
              <Button
                variant="primary"
                disabled={!nextAllowed}
                focusableWhenDisabled
                title={
                  !nextAllowed && step === 'install' ? 'Waiting for the first event' : undefined
                }
                onClick={() => {
                  const i = STEPS.findIndex((s) => s.id === step);
                  const next = STEPS[i + 1];
                  if (nextAllowed && next) void go(next.id);
                }}
              >
                Next
                <IconArrowRight size={16} stroke={1.75} aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </Frame>
  );
}
