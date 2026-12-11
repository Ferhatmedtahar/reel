import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { IconDeviceDesktop, IconMoon, IconSun, type Icon } from '@tabler/icons-react';
import type { Theme } from '../../shared/state/theme.ts';
import { useThemePreference } from './theme-sync.tsx';

const THEMES: { id: Theme; label: string; icon: Icon }[] = [
  { id: 'system', label: 'System', icon: IconDeviceDesktop },
  { id: 'light', label: 'Light', icon: IconSun },
  { id: 'dark', label: 'Dark', icon: IconMoon },
];

/** Icon-only so it fits however narrow the sidebar is dragged; names live in the tooltip and aria-label. */
export function ThemeToggle() {
  const { theme, setTheme } = useThemePreference();
  return (
    <ToggleGroup
      aria-label="Theme"
      value={[theme]}
      onValueChange={(v) => {
        const next = v[0] as Theme | undefined;
        if (next) setTheme(next);
      }}
      className="flex gap-0.5 rounded-lg border border-line bg-sunken/60 p-0.5"
    >
      {THEMES.map((t) => (
        <Toggle
          key={t.id}
          value={t.id}
          aria-label={t.label}
          title={t.label}
          className="flex h-7 min-w-0 flex-1 items-center justify-center rounded-md text-muted transition-colors hover:text-ink data-[pressed]:bg-raised data-[pressed]:text-accent-ink data-[pressed]:shadow-[0_0_0_1px_var(--line-strong)]"
        >
          <t.icon size={15} stroke={1.75} aria-hidden="true" />
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
