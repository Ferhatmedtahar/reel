import { NavLink, Outlet } from 'react-router';
import { Logo } from '../shared/ui/logo.tsx';
import { ThemeToggle } from '../shared/ui/theme-toggle.tsx';

const NAV = [{ to: '/sessions', label: 'Sessions' }];

export function AppShell() {
  return (
    <div className="flex h-dvh flex-col md:flex-row">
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
        <div className="w-56 md:w-auto">
          <ThemeToggle />
        </div>
      </aside>
      <main className="min-h-0 min-w-0 flex-1">
        <Outlet />
      </main>
    </div>
  );
}
