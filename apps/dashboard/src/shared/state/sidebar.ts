import { create } from 'zustand';

export const SIDEBAR_MIN = 64; // icon rail
export const SIDEBAR_MAX = 320;
export const SIDEBAR_DEFAULT = 240;
/** Dragged below this, the sidebar snaps to the icon rail. */
const SNAP = 140;
/** At this width or less the labels are hidden. */
export const RAIL_MAX = 96;

const KEY = 'sidebar.width';

function read(): number {
  try {
    const n = Number(localStorage.getItem(KEY));
    return Number.isFinite(n) && n >= SIDEBAR_MIN && n <= SIDEBAR_MAX ? n : SIDEBAR_DEFAULT;
  } catch {
    return SIDEBAR_DEFAULT;
  }
}

/** Clamps, and snaps small widths to the icon rail. */
export const normalizeWidth = (w: number): number =>
  w < SNAP ? SIDEBAR_MIN : Math.min(SIDEBAR_MAX, Math.round(w));

interface SidebarState {
  width: number;
  setWidth: (w: number) => void;
  /** Persists the current width. Called when a drag ends, not on every pixel. */
  commit: () => void;
}

export const useSidebar = create<SidebarState>((set, get) => ({
  width: read(),
  setWidth: (w) => set({ width: normalizeWidth(w) }),
  commit: () => {
    try {
      localStorage.setItem(KEY, String(get().width));
    } catch {
      /* private mode: the width just resets next visit */
    }
  },
}));
