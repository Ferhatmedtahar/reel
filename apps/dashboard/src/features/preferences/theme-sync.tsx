import { useEffect, useRef } from 'react';
import { useTheme, type Theme } from '../../shared/state/theme.ts';
import { usePreferences, useSavePreference } from './api.ts';

/** The theme control's behaviour: change instantly on screen, then save to the server. */
export function useThemePreference() {
  const { theme, setTheme } = useTheme();
  const save = useSavePreference();
  return {
    theme,
    setTheme(next: Theme) {
      setTheme(next);
      save.mutate({ key: 'theme', value: next });
    },
  };
}

/**
 * Once per sign-in, adopt the theme saved on the server (so it follows the admin across browsers).
 * localStorage still gives the flash-free first paint before this runs.
 */
export function ThemeSync() {
  const prefs = usePreferences();
  const adopted = useRef(false);
  useEffect(() => {
    const saved = prefs.data?.theme;
    if (adopted.current || !saved) return;
    adopted.current = true;
    if (useTheme.getState().theme !== saved) useTheme.getState().setTheme(saved);
  }, [prefs.data]);
  return null;
}
