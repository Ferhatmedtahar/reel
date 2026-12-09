import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import type { Theme } from '../../shared/state/theme.ts';
import { useThemePreference } from './theme-sync.tsx';

const THEMES: Theme[] = ['system', 'light', 'dark'];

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
          key={t}
          value={t}
          className="h-7 flex-1 rounded-md px-2.5 text-xs font-medium capitalize text-muted hover:text-ink data-[pressed]:bg-accent data-[pressed]:text-on-accent"
        >
          {t}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
