import { ACCENT_IDS, ACCENTS, type AccentId } from '@app/shared';
import type { CSSProperties } from 'react';
import { useAccentPreference } from '../preferences/accent-sync.tsx';

/**
 * Pick the brand colour. Each chip shows the accent in the current mode, so what you click is what you get.
 * Buttons, the active nav bar, toggles, focus rings, glows and chart peaks all follow it.
 */
export function AccentPicker() {
  const { accent, setAccent } = useAccentPreference();
  return (
    <div role="radiogroup" aria-label="Accent colour" className="flex flex-wrap gap-2">
      {ACCENT_IDS.map((id: AccentId) => {
        const selected = id === accent;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => setAccent(id)}
            className={`group inline-flex h-9 items-center gap-2.5 rounded-lg border bg-raised px-3 text-sm font-medium transition-[border-color,box-shadow,color] ${selected ? 'border-[var(--swatch-light)] text-ink shadow-[0_0_16px_-3px_var(--swatch-light)] dark:border-[var(--swatch-dark)] dark:shadow-[0_0_16px_-3px_var(--swatch-dark)]' : 'border-line-strong text-muted hover:border-muted/60 hover:text-ink'}`}
            style={
              {
                '--swatch-light': ACCENTS[id].light.accent,
                '--swatch-dark': ACCENTS[id].dark.accent,
              } as CSSProperties
            }
          >
            <span
              aria-hidden="true"
              className="size-3 rounded-full [background:var(--swatch-light)] dark:[background:var(--swatch-dark)]"
            />
            {ACCENTS[id].label}
          </button>
        );
      })}
    </div>
  );
}
