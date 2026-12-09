import { Field } from '@base-ui/react/field';
import { useState, type FormEvent } from 'react';
import { ApiRequestError } from '../../shared/api/client.ts';
import { Button } from '../../shared/ui/button.tsx';
import { Logo } from '../../shared/ui/logo.tsx';
import { useLogin } from './api.ts';

export function LoginPage() {
  const [password, setPassword] = useState('');
  const login = useLogin();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (password) login.mutate(password);
  };

  const error = login.error;
  const message =
    error instanceof ApiRequestError && error.code === 'rate_limited'
      ? 'Too many attempts. Wait a few minutes and try again.'
      : error instanceof ApiRequestError && error.status === 401
        ? 'That password is not right.'
        : error
          ? error.message
          : null;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface px-4">
      <form
        onSubmit={submit}
        className="flex w-full max-w-sm flex-col gap-6 rounded-2xl border-2 border-line bg-raised p-8 shadow-neo"
      >
        <Logo />
        <Field.Root invalid={message !== null} className="flex flex-col gap-2">
          <Field.Label className="text-sm font-semibold">Admin password</Field.Label>
          <Field.Control
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-10 rounded-lg border-2 border-line bg-surface px-3 text-sm text-ink placeholder:text-muted"
          />
          {message ? (
            <p role="alert" className="text-sm text-accent-ink">
              {message}
            </p>
          ) : null}
        </Field.Root>
        <Button
          type="submit"
          variant="primary"
          disabled={login.isPending || !password}
          className="h-10"
        >
          {login.isPending ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </main>
  );
}
