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
      className="flex gap-1 rounded-lg border-2 border-line bg-raised p-1"
    >
      {THEMES.map((t) => (
        <Toggle
          key={t.id}
          value={t.id}
          aria-label={t.label}
          title={t.label}
          className="flex h-7 min-w-0 flex-1 items-center justify-center rounded-md text-muted hover:text-ink data-[pressed]:bg-accent data-[pressed]:text-on-accent"
        >
          <t.icon size={16} stroke={2} aria-hidden="true" />
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
