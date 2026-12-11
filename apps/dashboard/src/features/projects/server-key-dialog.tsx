import type { Project } from '@app/shared';
import { Dialog } from '@base-ui/react/dialog';
import { useState } from 'react';
import { Button } from '../../shared/ui/button.tsx';
import { useRotateSecretKey } from './api.ts';
import { KeyRow } from './key-row.tsx';

/** The Next.js setup. Other runtimes use `init` + `wrap` from `@app/node` the same way. */
function serverSnippet(origin: string): string {
  return `// instrumentation.ts
import { register as registerApp, onRequestError } from '@app/node/next';

export function register() {
  registerApp({ host: '${origin}', secretKey: process.env.APP_SECRET_KEY! });
}
export { onRequestError };`;
}

type Step = 'info' | 'confirm' | 'done';

/** Backend setup for one project, and rotating its secret key (the old key stops working at once). */
export function ServerKeyDialog({ project }: { project: Project }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>('info');
  const [copied, setCopied] = useState(false);
  const rotate = useRotateSecretKey(project.id);
  const snippet = serverSnippet(window.location.origin);

  const close = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setStep('info');
      rotate.reset();
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={close}>
      <Dialog.Trigger
        render={<Button className="h-8 text-xs" />}
        aria-label={`Backend setup for ${project.name}`}
      >
        Backend
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 bg-black/50 backdrop-blur-[2px]" />
        <Dialog.Popup className="fixed left-1/2 top-1/2 flex w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-5 rounded-2xl border border-line bg-raised p-6 text-ink shadow-popup">
          <div>
            <Dialog.Title className="text-lg font-semibold">
              Backend for {project.name}
            </Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-muted">
              Server errors, failed requests and logs from Next.js, Node, edge functions, Lambda or
              Workers. They show up in the session that made the request.
            </Dialog.Description>
          </div>

          {step === 'done' && rotate.data ? (
            <>
              <KeyRow
                label="New secret key"
                value={rotate.data.secretKey}
                hint="Copy it now: it cannot be shown again. Update APP_SECRET_KEY on every server."
              />
              <Dialog.Close render={<Button variant="primary" />}>Done</Dialog.Close>
            </>
          ) : step === 'confirm' ? (
            <>
              <p className="text-sm">
                The current secret key stops working immediately. Servers still using it lose their
                reports until you update them.
              </p>
              {rotate.isError ? (
                <p role="alert" className="text-sm text-accent-ink">
                  Could not rotate the key: {rotate.error.message}
                </p>
              ) : null}
              <div className="flex justify-end gap-2">
                <Button onClick={() => setStep('info')} disabled={rotate.isPending}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  disabled={rotate.isPending}
                  onClick={() => rotate.mutate(undefined, { onSuccess: () => setStep('done') })}
                >
                  {rotate.isPending ? 'Rotating…' : 'Rotate key'}
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium">Next.js setup</span>
                <code className="block overflow-x-auto whitespace-pre rounded-lg border border-line bg-sunken px-3 py-2.5 font-mono text-xs">
                  {snippet}
                </code>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-muted">
                    Keep the secret key in a server environment variable, never in browser code.
                  </p>
                  <Button
                    className="h-8 text-xs"
                    onClick={() => {
                      void navigator.clipboard.writeText(snippet).then(() => setCopied(true));
                      setTimeout(() => setCopied(false), 1500);
                    }}
                  >
                    {copied ? 'Copied' : 'Copy'}
                  </Button>
                </div>
              </div>
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-muted">Lost the key, or it leaked?</p>
                <Button onClick={() => setStep('confirm')}>Rotate secret key</Button>
              </div>
            </>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
