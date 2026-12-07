import { create } from 'zustand';

export type Theme = 'system' | 'light' | 'dark';

const KEY = 'theme';
const query = () => matchMedia('(prefers-color-scheme: dark)');

function read(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

export function applyTheme(theme: Theme) {
  const dark = theme === 'dark' || (theme === 'system' && query().matches);
  document.documentElement.classList.toggle('dark', dark);
}

interface ThemeState {
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

/**
 * UI state only. In M1 the saved preference moves to the server (per admin);
 * localStorage stays as the instant, flash-free first paint.
 */
export const useTheme = create<ThemeState>((set) => ({
  theme: read(),
  setTheme: (theme) => {
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      /* private mode: keep working without persistence */
    }
    applyTheme(theme);
    set({ theme });
  },
}));

/** Follow the OS while the theme is "system". Call once at startup. */
export function watchSystemTheme() {
  const mq = query();
  const onChange = () => {
    if (useTheme.getState().theme === 'system') applyTheme('system');
  };
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}
