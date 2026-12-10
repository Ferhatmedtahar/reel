/*
 * Reel brand mark and wordmark. Masters and guidelines: docs/brand/reel/.
 * Colours come from the theme tokens, so the mark follows light and dark mode:
 * reels in --ink, smile in --accent (the one orange). The reel holes are real holes, so the page shows through.
 */

const REELS =
  'M18 96a52 52 0 1 0 104 0a52 52 0 1 0 -104 0ZM48 96a22 22 0 1 0 44 0a22 22 0 1 0 -44 0ZM134 96a52 52 0 1 0 104 0a52 52 0 1 0 -104 0ZM164 96a22 22 0 1 0 44 0a22 22 0 1 0 -44 0Z';
const HUBS =
  'M59 96a11 11 0 1 0 22 0a11 11 0 1 0 -22 0ZM175 96a11 11 0 1 0 22 0a11 11 0 1 0 -22 0Z';
const SMILE =
  'M82.9 171.05a11 11 0 0 0-7.42 3.98 11 11 0 0 0 1.55 15.48C93.09 203.65 110.33 211 128 211c17.67 0 34.91-7.35 50.96-20.49a11 11 0 0 0 1.55-15.48 11 11 0 0 0-15.48-1.55C151.76 184.35 139.67 189 128 189c-11.67 0-23.76-4.65-37.04-15.51a11 11 0 0 0-8.06-2.44Z';
const WORDMARK =
  'M338 38a12 12 0 0 0-12 12v150a12 12 0 0 0 24 0V50a12 12 0 0 0-12-12ZM13 88a12 12 0 0 0-12 12v100a12 12 0 0 0 24 0v-60c0-11 3.29-16.51 9.16-20.87C40.02 114.78 49.71 112 62 112a12 12 0 0 0 0-24c-13.97 0-27.21 2.57-38.16 9.21A12 12 0 0 0 13 88Zm123.83 10.18c-16.98 1.39-32.71 11.11-41.3 26.62-4.36 7.86-6.46 16.5-6.48 25.07A12 12 0 0 0 89 150l.08.19c.06 13.85 5.59 27.53 16.13 37.53 17.15 16.28 43.3 18.91 63.35 6.38a12 12 0 0 0-12.72-20.36c-10.87 6.8-24.81 5.4-34.11-3.43-2.57-2.43-4.53-5.27-5.98-8.31H181a12 12 0 0 0 12-12c0-23.64-16.09-44.42-38.98-50.34-5.72-1.48-11.52-1.94-17.19-1.48Zm116 0c-16.98 1.39-32.71 11.11-41.3 26.62-4.36 7.86-6.46 16.5-6.48 25.07A12 12 0 0 0 205 150l.08.19c.06 13.85 5.59 27.53 16.13 37.53 17.15 16.28 43.3 18.91 63.35 6.38a12 12 0 0 0-12.72-20.36c-10.87 6.8-24.81 5.4-34.11-3.43-2.57-2.43-4.53-5.27-5.98-8.31H297a12 12 0 0 0 12-12c0-23.64-16.09-44.42-38.98-50.34-5.72-1.48-11.52-1.94-17.19-1.48ZM138.73 122.08c3.05-.24 6.18.01 9.28.82 8.27 2.13 14.76 7.8 18.22 15.1h-50.42c.25-.52.42-1.06.71-1.57 4.66-8.41 13.06-13.63 22.21-14.35Zm116 0c3.05-.24 6.18.01 9.28.82 8.27 2.13 14.76 7.8 18.22 15.1h-50.42c.25-.52.42-1.06.71-1.57 4.66-8.41 13.06-13.63 22.21-14.35Z';

/** The two-reel face. Square, content centred optically. */
export function LogoMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="12 12 232 232" aria-hidden="true">
      <path d={REELS} fill="var(--ink)" fillRule="evenodd" />
      <path d={HUBS} fill="var(--ink)" />
      <path d={SMILE} fill="var(--accent)" />
    </svg>
  );
}

/** Mark + drawn wordmark. The name is announced once for screen readers. */
export function Logo() {
  return (
    <span className="flex items-center gap-2" role="img" aria-label="Reel">
      <LogoMark size={30} />
      <svg height={18} viewBox="0 36 352 178" aria-hidden="true" className="text-ink">
        <path d={WORDMARK} fill="currentColor" />
      </svg>
    </span>
  );
}
