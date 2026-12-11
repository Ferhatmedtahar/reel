import { PAT_DEFAULT_DAYS, type CreatedApiToken, type Project } from '@app/shared';
import { Dialog } from '@base-ui/react/dialog';
import { useState, type FormEvent } from 'react';
import { Button } from '../../shared/ui/button.tsx';
import { KeyRow } from '../projects/key-row.tsx';
import { useCreateToken } from './api.ts';

const LIFETIMES = [
  { days: 30, label: '30 days' },
  { days: PAT_DEFAULT_DAYS, label: '90 days' },
  { days: 365, label: '1 year' },
];

/** Create a personal access token for tools that cannot do the OAuth login. Shown once. */
export function TokenDialog({ projects }: { projects: Project[] }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [days, setDays] = useState(PAT_DEFAULT_DAYS);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [created, setCreated] = useState<CreatedApiToken | null>(null);
  const create = useCreateToken();

  const reset = () => {
    setName('');
    setDays(PAT_DEFAULT_DAYS);
    setPicked(new Set());
    setCreated(null);
    create.reset();
  };
  const toggle = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || picked.size === 0) return;
    create.mutate(
      { name: name.trim(), projectIds: [...picked], expiresInDays: days },
      { onSuccess: setCreated },
    );
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <Dialog.Trigger render={<Button />}>New token</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 bg-black/50 backdrop-blur-[2px]" />
        <Dialog.Popup className="fixed left-1/2 top-1/2 flex max-h-[90dvh] w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-5 overflow-auto rounded-2xl border border-line bg-raised p-6 text-ink shadow-popup">
          {created ? (
            <>
              <div>
                <Dialog.Title className="text-lg font-semibold">
                  {created.name} is ready
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-sm text-muted">
                  Copy it now: it is stored hashed and cannot be shown again.
                </Dialog.Description>
              </div>
              <KeyRow
                label="Personal access token"
                value={created.token}
                hint="Send it as Authorization: Bearer … to /mcp. Read-only."
              />
              <Dialog.Close render={<Button variant="primary" />}>Done</Dialog.Close>
            </>
          ) : (
            <form onSubmit={submit} className="flex flex-col gap-5">
              <div>
                <Dialog.Title className="text-lg font-semibold">New personal token</Dialog.Title>
                <Dialog.Description className="mt-1 text-sm text-muted">
                  For AI tools without a login flow. Prefer connecting with OAuth when you can.
                </Dialog.Description>
              </div>
              <label className="flex flex-col gap-2 text-sm font-medium">
                Name
                <input
                  autoFocus
                  value={name}
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="CI agent"
                  className="field h-9 px-3 text-sm font-normal"
                />
              </label>
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-sm font-medium">Projects it may read</legend>
                {projects.length === 0 ? (
                  <p className="text-sm text-muted">Create a project first.</p>
                ) : (
                  projects.map((p) => (
                    <label
                      key={p.id}
                      className="flex cursor-pointer items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        className="size-4 accent-accent"
                        checked={picked.has(p.id)}
                        onChange={() => toggle(p.id)}
                      />
                      {p.name}
                    </label>
                  ))
                )}
              </fieldset>
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-sm font-medium">Expires after</legend>
                <div className="flex gap-2">
                  {LIFETIMES.map((l) => (
                    <label
                      key={l.days}
                      className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${days === l.days ? 'border-accent bg-accent-soft text-accent-ink shadow-[0_0_14px_-3px_var(--glow)]' : 'border-line bg-surface hover:border-line-strong'}`}
                    >
                      <input
                        type="radio"
                        name="lifetime"
                        className="sr-only"
                        checked={days === l.days}
                        onChange={() => setDays(l.days)}
                      />
                      {l.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              {create.isError ? (
                <p role="alert" className="text-sm text-accent-ink">
                  {create.error.message}
                </p>
              ) : null}
              <div className="flex justify-end gap-2">
                <Dialog.Close render={<Button />}>Cancel</Dialog.Close>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={create.isPending || !name.trim() || picked.size === 0}
                >
                  {create.isPending ? 'Creating…' : 'Create token'}
                </Button>
              </div>
            </form>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
