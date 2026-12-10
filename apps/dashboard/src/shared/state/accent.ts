import { ACCENTS, DEFAULT_ACCENT, isAccentId, type AccentId } from '@app/shared';
import { create } from 'zustand';

const KEY = 'accent';

function read(): AccentId {
  try {
    const v = localStorage.getItem(KEY);
    return isAccentId(v) ? v : DEFAULT_ACCENT;
  } catch {
    return DEFAULT_ACCENT;
  }
}

/**
 * Writes the accent tokens onto <html> as custom properties. Light and dark values both go on the root;
 * index.css picks one set per mode, so a theme switch needs no JavaScript.
 */
export function applyAccent(id: AccentId) {
  const a = ACCENTS[id];
  const style = document.documentElement.style;
  for (const [mode, tokens] of [
    ['light', a.light],
    ['dark', a.dark],
  ] as const) {
    style.setProperty(`--accent-${mode}`, tokens.accent);
    style.setProperty(`--accent-ink-${mode}`, tokens.accentInk);
    style.setProperty(`--accent-soft-${mode}`, tokens.accentSoft);
  }
}

interface AccentState {
  accent: AccentId;
  setAccent: (id: AccentId) => void;
}

export const useAccent = create<AccentState>((set) => ({
  accent: read(),
  setAccent: (accent) => {
    try {
      localStorage.setItem(KEY, accent);
    } catch {
      /* private mode: the choice just resets next visit */
    }
    applyAccent(accent);
    set({ accent });
  },
}));

// Apply before the first paint so the chosen colour never flashes orange first.
applyAccent(useAccent.getState().accent);
