import { Outlet } from 'react-router';
import { Button } from '../../shared/ui/button.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import { useMe } from './api.ts';
import { LoginPage } from './login-page.tsx';

/** Everything below this renders only for a signed-in admin. */
export function AuthGate() {
  const me = useMe();

  if (me.isPending) {
    return (
      <div className="flex min-h-dvh items-center justify-center" role="status" aria-busy="true">
        <p className="text-sm text-muted">Loading…</p>
      </div>
    );
  }
  if (me.isError) {
    return (
      <StateView
        tone="error"
        title="Could not reach the server"
        description={me.error.message}
        action={
          <Button variant="primary" onClick={() => void me.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }
  return me.data ? <Outlet /> : <LoginPage />;
}
