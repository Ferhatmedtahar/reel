import { useSyncExternalStore } from 'react';

export interface DesignTokens {
  dark: boolean;
  /** Resolved colours (canvas effects cannot read CSS variables). */
  accent: string;
  accentInk: string;
  raised: string;
  ink: string;
  muted: string;
}

const FALLBACK: DesignTokens = {
  dark: false,
  accent: '#f2641a',
  accentInk: '#b83a08',
  raised: '#ffffff',
  ink: '#0a0a0a',
  muted: '#52525b',
};

let cached: DesignTokens = FALLBACK;
let cacheKey = '';

function read(): DesignTokens {
  const root = document.documentElement;
  const css = getComputedStyle(root);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const next: DesignTokens = {
    dark: root.classList.contains('dark'),
    accent: v('--accent', FALLBACK.accent),
    accentInk: v('--accent-ink', FALLBACK.accentInk),
    raised: v('--raised', FALLBACK.raised),
    ink: v('--ink', FALLBACK.ink),
    muted: v('--muted', FALLBACK.muted),
  };
  const key = JSON.stringify(next);
  if (key !== cacheKey) {
    cacheKey = key;
    cached = next;
  }
  return cached;
}

/** Theme and accent live on <html> (class and custom properties): watch both. */
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'style'],
  });
  return () => observer.disconnect();
}

/** The dashboard's current theme colours, for the third-party canvas effects we wrap. */
export function useDesignTokens(): DesignTokens {
  return useSyncExternalStore(subscribe, read, () => FALLBACK);
}
