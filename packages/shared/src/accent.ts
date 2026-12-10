/**
 * The brand accent. Orange is the default; the admin can pick another. Each accent has four tokens per
 * mode, so text on it and text in it both stay readable (WCAG AA):
 *   accent      fills: primary buttons, the active nav item, the logo smile
 *   accentInk   accent used as small text, on white or cream
 *   accentSoft  tinted backgrounds: icon tiles, hover states
 * `on-accent` (text on a fill) stays the ink colour in light mode and the page colour in dark mode.
 */
export const ACCENTS = {
  orange: {
    label: 'Orange',
    light: { accent: '#F2641A', accentInk: '#C2410C', accentSoft: '#FDE6D6' },
    dark: { accent: '#FF7A33', accentInk: '#FF9A63', accentSoft: '#3A2518' },
  },
  green: {
    label: 'Green',
    light: { accent: '#2BB673', accentInk: '#15803D', accentSoft: '#DCF5E5' },
    dark: { accent: '#4ADE80', accentInk: '#4ADE80', accentSoft: '#16321F' },
  },
  blue: {
    label: 'Blue',
    light: { accent: '#4B8DF8', accentInk: '#1D4ED8', accentSoft: '#DBEAFE' },
    dark: { accent: '#60A5FA', accentInk: '#93C5FD', accentSoft: '#172A45' },
  },
  red: {
    label: 'Red',
    light: { accent: '#F06258', accentInk: '#B91C1C', accentSoft: '#FDE2E0' },
    dark: { accent: '#F87171', accentInk: '#FCA5A5', accentSoft: '#3A1C1C' },
  },
  violet: {
    label: 'Violet',
    light: { accent: '#A78BFA', accentInk: '#6D28D9', accentSoft: '#EDE9FE' },
    dark: { accent: '#A78BFA', accentInk: '#C4B5FD', accentSoft: '#2A1F42' },
  },
  teal: {
    label: 'Teal',
    light: { accent: '#2DD4BF', accentInk: '#0F766E', accentSoft: '#CCFBF1' },
    dark: { accent: '#2DD4BF', accentInk: '#5EEAD4', accentSoft: '#123C38' },
  },
} as const;

export type AccentId = keyof typeof ACCENTS;
export const ACCENT_IDS = Object.keys(ACCENTS) as AccentId[];
export const DEFAULT_ACCENT: AccentId = 'orange';

export function isAccentId(v: unknown): v is AccentId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(ACCENTS, v);
}
