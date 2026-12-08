import { create } from 'zustand';

export const RANGES = ['24h', '7d', '30d', '90d'] as const;
export type Range = (typeof RANGES)[number];

const HOUR = 3_600_000;
export const RANGE_MS: Record<Range, number> = {
  '24h': 24 * HOUR,
  '7d': 7 * 24 * HOUR,
  '30d': 30 * 24 * HOUR,
  '90d': 90 * 24 * HOUR,
};

const PROJECT_KEY = 'scope.project';

function readProject(): string | null {
  try {
    return localStorage.getItem(PROJECT_KEY);
  } catch {
    return null;
  }
}

/** The time window a range means right now. `to` leans a minute ahead so a just-sent event is inside it. */
export function windowFor(range: Range, now: number = Date.now()) {
  return { from: now - RANGE_MS[range], to: now + 60_000 };
}

interface ScopeState {
  /** The project every analytics page shows. null until the admin picks one (the first is used). */
  projectId: string | null;
  range: Range;
  setProjectId: (id: string) => void;
  setRange: (range: Range) => void;
}

/** What the admin is looking at: one project, one time range. UI state only; data lives in TanStack Query. */
export const useScope = create<ScopeState>((set) => ({
  projectId: readProject(),
  range: '7d',
  setProjectId: (projectId) => {
    try {
      localStorage.setItem(PROJECT_KEY, projectId);
    } catch {
      /* private mode: the choice just will not survive a reload */
    }
    set({ projectId });
  },
  setRange: (range) => set({ range }),
}));
