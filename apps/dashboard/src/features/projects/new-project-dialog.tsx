import type { CreatedProject } from '@app/shared';
import { Dialog } from '@base-ui/react/dialog';
import { Field } from '@base-ui/react/field';
import { useState, type FormEvent } from 'react';
import { Button } from '../../shared/ui/button.tsx';
import { useCreateProject } from './api.ts';
import { InstallSnippet } from './install-snippet.tsx';

function KeyRow({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-lg bg-surface px-3 py-2 font-mono text-xs">
          {value}
        </code>
        <Button
          onClick={() => {
            void navigator.clipboard.writeText(value).then(() => setCopied(true));
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export function NewProjectDialog() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [created, setCreated] = useState<CreatedProject | null>(null);
  const create = useCreateProject();

  const reset = () => {
    setName('');
    setCreated(null);
    create.reset();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) create.mutate({ name }, { onSuccess: setCreated });
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <Dialog.Trigger render={<Button variant="primary" />}>New project</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 bg-black/40" />
        <Dialog.Popup className="fixed left-1/2 top-1/2 w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-raised p-6 text-ink">
          {created ? (
            <div className="flex flex-col gap-5">
              <div>
                <Dialog.Title className="text-lg font-semibold">
                  {created.name} is ready
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-sm text-muted">
                  Copy the secret key now. It is stored hashed and cannot be shown again.
                </Dialog.Description>
              </div>
              <KeyRow
                label="Public key"
                value={created.publicKey}
                hint="Goes in the script tag on your site."
              />
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">Install</span>
                <InstallSnippet publicKey={created.publicKey} />
              </div>
              <KeyRow
                label="Secret key"
                value={created.secretKey}
                hint="For server-side use only. Never put it in a browser."
              />
              <Dialog.Close render={<Button variant="primary" />}>Done</Dialog.Close>
            </div>
          ) : (
            <form onSubmit={submit} className="flex flex-col gap-5">
              <Dialog.Title className="text-lg font-semibold">New project</Dialog.Title>
              <Field.Root invalid={create.isError} className="flex flex-col gap-2">
                <Field.Label className="text-sm font-medium">Name</Field.Label>
                <Field.Control
                  autoFocus
                  value={name}
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="My website"
                  className="h-10 rounded-lg bg-surface px-3 text-sm text-ink placeholder:text-muted"
                />
                {create.isError ? (
                  <p role="alert" className="text-sm text-accent-ink">
                    {create.error.message}
                  </p>
                ) : null}
              </Field.Root>
              <div className="flex justify-end gap-2">
                <Dialog.Close render={<Button />}>Cancel</Dialog.Close>
                <Button type="submit" variant="primary" disabled={create.isPending || !name.trim()}>
                  {create.isPending ? 'Creating…' : 'Create'}
                </Button>
              </div>
            </form>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
