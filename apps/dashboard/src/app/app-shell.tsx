import {
  IconAlertOctagon,
  IconBell,
  IconChartBar,
  IconFlame,
  IconFolders,
  IconLogout,
  IconMenu2,
  IconPlayerPlay,
  IconPlugConnected,
  IconRobot,
  IconRoute,
  IconSettings,
  IconSparkles,
  IconVideo,
  IconUsers,
  IconX,
  type Icon,
} from '@tabler/icons-react';
import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { NavLink, Outlet } from 'react-router';
import { useLogout } from '../features/auth/api.ts';
import { RangeSync } from '../features/scope/range-sync.tsx';
import { AccentSync } from '../features/preferences/accent-sync.tsx';
import { ThemeSync } from '../features/preferences/theme-sync.tsx';
import { ThemeToggle } from '../features/preferences/theme-toggle.tsx';
import { RAIL_MAX, SIDEBAR_MAX, SIDEBAR_MIN, useSidebar } from '../shared/state/sidebar.ts';
import { Button } from '../shared/ui/button.tsx';
import { Logo, LogoMark } from '../shared/ui/logo.tsx';

const NAV: { to: string; label: string; icon: Icon }[] = [
  { to: '/overview', label: 'Overview', icon: IconChartBar },
  { to: '/assistant', label: 'Assistant', icon: IconSparkles },
  { to: '/routes', label: 'Routes', icon: IconRoute },
  { to: '/heatmaps', label: 'Heatmaps', icon: IconFlame },
  { to: '/sessions', label: 'Sessions', icon: IconPlayerPlay },
  { to: '/users', label: 'Users', icon: IconUsers },
  { to: '/errors', label: 'Errors', icon: IconAlertOctagon },
  { to: '/recording', label: 'Recording', icon: IconVideo },
  { to: '/alerts', label: 'Alerts', icon: IconBell },
  { to: '/projects', label: 'Projects', icon: IconFolders },
  { to: '/ai', label: 'AI access', icon: IconRobot },
  { to: '/integrations', label: 'Integrations', icon: IconPlugConnected },
  { to: '/settings', label: 'Settings', icon: IconSettings },
];

function NavItems({ rail, onNavigate }: { rail: boolean; onNavigate?: () => void }) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {!rail ? <span className="px-3 pb-1.5 text-xs font-medium text-muted">Workspace</span> : null}
      {NAV.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          title={rail ? n.label : undefined}
          aria-label={rail ? n.label : undefined}
          onClick={onNavigate}
          className={({ isActive }) =>
            `relative flex items-center rounded-lg text-sm font-medium transition-colors ${rail ? 'size-9 justify-center self-center' : 'gap-2.5 px-3 py-1.5'} ${isActive ? 'bg-accent-soft text-ink [&>svg]:text-accent-ink' : 'text-muted hover:bg-sunken hover:text-ink'}`
          }
        >
          <n.icon size={17} stroke={1.75} aria-hidden="true" className="shrink-0" />
          {rail ? null : <span className="truncate">{n.label}</span>}
        </NavLink>
      ))}
    </nav>
  );
}

/** Drag handle on the sidebar's right edge. Pointer drag, arrow keys, double click to collapse or restore. */
function ResizeHandle() {
  const { width, setWidth, commit } = useSidebar();

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    setWidth(e.clientX);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.releasePointerCapture(e.pointerId);
    commit();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 48 : 16;
    if (e.key === 'ArrowLeft') setWidth(width - step);
    else if (e.key === 'ArrowRight') setWidth(Math.max(width, 150) + step);
    else return;
    e.preventDefault();
    commit();
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize sidebar"
      aria-valuemin={SIDEBAR_MIN}
      aria-valuemax={SIDEBAR_MAX}
      aria-valuenow={width}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onKeyDown={onKeyDown}
      onDoubleClick={() => {
        setWidth(width <= RAIL_MAX ? 240 : 0);
        commit();
      }}
      className="group absolute -right-2 top-0 z-10 flex h-full w-4 cursor-col-resize touch-none select-none justify-center"
    >
      <span className="h-full w-px bg-transparent transition-colors group-hover:bg-accent group-focus-visible:bg-accent group-active:bg-accent" />
    </div>
  );
}

export function AppShell() {
  const logout = useLogout();
  const width = useSidebar((s) => s.width);
  const [menuOpen, setMenuOpen] = useState(false);
  const rail = width <= RAIL_MAX;

  return (
    <div className="flex h-dvh flex-col md:flex-row">
      <ThemeSync />
      <AccentSync />
      <RangeSync />

      {/* Phone and small tablet: a slim top bar with a menu that drops down. */}
      <header className="relative z-20 shrink-0 border-b border-line bg-raised md:hidden">
        <div className="flex h-14 items-center justify-between px-4">
          <Logo />
          <Button
            className="size-9 px-0"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? <IconX size={18} stroke={1.75} /> : <IconMenu2 size={18} stroke={1.75} />}
          </Button>
        </div>
        {menuOpen ? (
          <div
            id="mobile-menu"
            className="absolute inset-x-0 top-full flex max-h-[calc(100dvh-3.5rem)] flex-col gap-4 overflow-auto border-b border-line bg-raised p-3 shadow-popup"
          >
            <NavItems rail={false} onNavigate={() => setMenuOpen(false)} />
            <div className="flex flex-col gap-2">
              <ThemeToggle />
              <Button onClick={() => logout.mutate()} disabled={logout.isPending} className="h-9">
                <IconLogout size={14} stroke={1.75} aria-hidden="true" />
                Sign out
              </Button>
            </div>
          </div>
        ) : null}
      </header>

      {/* Desktop: resizable. Drag the edge, use arrow keys, or double click to collapse to icons. */}
      <aside
        style={{ width }}
        className="relative hidden shrink-0 flex-col gap-6 border-r border-line bg-raised px-3 py-5 md:flex"
      >
        <div className={rail ? 'flex justify-center' : 'px-2'}>
          {rail ? <LogoMark size={28} /> : <Logo />}
        </div>
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-1 py-0.5">
          <NavItems rail={rail} />
        </div>
        <div className="flex flex-col gap-2">
          {rail ? null : <ThemeToggle />}
          <Button
            onClick={() => logout.mutate()}
            disabled={logout.isPending}
            className={rail ? 'size-9 self-center px-0' : 'h-8 text-xs'}
            title={rail ? 'Sign out' : undefined}
            aria-label="Sign out"
          >
            <IconLogout size={rail ? 17 : 14} stroke={1.75} aria-hidden="true" />
            {rail ? null : 'Sign out'}
          </Button>
        </div>
        <ResizeHandle />
      </aside>

      <main className="min-h-0 min-w-0 flex-1 overflow-auto bg-surface pb-8">
        <Outlet />
      </main>
    </div>
  );
}
