import {
  IconAlertOctagon,
  IconChartBar,
  IconFlame,
  IconFolders,
  IconLogout,
  IconPlayerPlay,
  IconPlugConnected,
  IconRobot,
  IconRoute,
  IconUsers,
  type Icon,
} from '@tabler/icons-react';
import { NavLink, Outlet } from 'react-router';
import { useLogout } from '../features/auth/api.ts';
import { RangeSync } from '../features/scope/range-sync.tsx';
import { ThemeSync } from '../features/preferences/theme-sync.tsx';
import { ThemeToggle } from '../features/preferences/theme-toggle.tsx';
import { Button } from '../shared/ui/button.tsx';
import { Logo } from '../shared/ui/logo.tsx';

const NAV: { to: string; label: string; icon: Icon }[] = [
  { to: '/overview', label: 'Overview', icon: IconChartBar },
  { to: '/routes', label: 'Routes', icon: IconRoute },
  { to: '/heatmaps', label: 'Heatmaps', icon: IconFlame },
  { to: '/sessions', label: 'Sessions', icon: IconPlayerPlay },
  { to: '/users', label: 'Users', icon: IconUsers },
  { to: '/errors', label: 'Errors', icon: IconAlertOctagon },
  { to: '/projects', label: 'Projects', icon: IconFolders },
  { to: '/ai', label: 'AI access', icon: IconRobot },
  { to: '/integrations', label: 'Integrations', icon: IconPlugConnected },
];

export function AppShell() {
  const logout = useLogout();
  return (
    <div className="flex h-dvh flex-col md:flex-row">
      <ThemeSync />
      <RangeSync />
      <aside className="flex shrink-0 items-center justify-between gap-4 border-b-2 border-line bg-raised px-4 py-3 md:w-60 md:border-b-0 md:border-r-2 md:flex-col md:items-stretch md:justify-start md:gap-8 md:px-3 md:py-5">
        <div className="md:px-2">
          <Logo />
        </div>
        <nav aria-label="Main" className="hidden flex-1 flex-col gap-1 md:flex">
          <span className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-muted">
            Workspace
          </span>
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg border-2 px-3 py-2 text-sm font-semibold transition-colors ${isActive ? 'border-line bg-accent text-on-accent shadow-neo-sm' : 'border-transparent text-muted hover:bg-sunken hover:text-ink'}`
              }
            >
              <n.icon size={18} stroke={2} aria-hidden="true" />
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
            <IconLogout size={14} stroke={2} aria-hidden="true" />
            Sign out
          </Button>
        </div>
      </aside>
      <main className="min-h-0 min-w-0 flex-1 overflow-auto bg-surface">
        <Outlet />
      </main>
    </div>
  );
}
