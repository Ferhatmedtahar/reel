import { NavLink, Outlet } from 'react-router';
import { useLogout } from '../features/auth/api.ts';
import { RangeSync } from '../features/scope/range-sync.tsx';
import { ThemeSync } from '../features/preferences/theme-sync.tsx';
import { ThemeToggle } from '../features/preferences/theme-toggle.tsx';
import { Button } from '../shared/ui/button.tsx';
import { Logo } from '../shared/ui/logo.tsx';

const NAV = [
  { to: '/overview', label: 'Overview' },
  { to: '/routes', label: 'Routes' },
  { to: '/heatmaps', label: 'Heatmaps' },
  { to: '/sessions', label: 'Sessions' },
  { to: '/users', label: 'Users' },
  { to: '/errors', label: 'Errors' },
  { to: '/projects', label: 'Projects' },
  { to: '/ai', label: 'AI access' },
  { to: '/integrations', label: 'Integrations' },
];

export function AppShell() {
  const logout = useLogout();
  return (
    <div className="flex h-dvh flex-col md:flex-row">
      <ThemeSync />
      <RangeSync />
      <aside className="flex shrink-0 items-center justify-between gap-4 bg-raised px-4 py-3 md:w-56 md:flex-col md:items-stretch md:justify-start md:gap-8 md:px-3 md:py-5">
        <div className="md:px-2">
          <Logo />
        </div>
        <nav aria-label="Main" className="hidden flex-1 flex-col gap-1 md:flex">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              className={({ isActive }) =>
                `rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-surface text-ink' : 'text-muted hover:text-ink'}`
              }
            >
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex w-56 flex-col gap-2 md:w-auto">
          <ThemeToggle />
          <Button
            onClick={() => logout.mutate()}
            disabled={logout.isPending}
            className="h-8 text-xs"
          >
            Sign out
          </Button>
        </div>
      </aside>
      <main className="min-h-0 min-w-0 flex-1">
        <Outlet />
      </main>
    </div>
  );
}
