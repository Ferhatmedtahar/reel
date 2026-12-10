import { ACCENT_IDS, ACCENTS, type AccentId } from '@app/shared';
import { IconCheck } from '@tabler/icons-react';
import type { CSSProperties } from 'react';
import { useAccentPreference } from '../preferences/accent-sync.tsx';

/**
 * Pick the brand colour. Swatches show each accent in the current mode, so what you click is what you get.
 * The logo's smile, buttons, active nav and charts all follow it.
 */
export function AccentPicker() {
  const { accent, setAccent } = useAccentPreference();
  return (
    <div role="radiogroup" aria-label="Accent colour" className="flex flex-wrap gap-2.5">
      {ACCENT_IDS.map((id: AccentId) => {
        const selected = id === accent;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={ACCENTS[id].label}
            title={ACCENTS[id].label}
            onClick={() => setAccent(id)}
            className={`flex size-10 items-center justify-center rounded-xl border-2 border-line [background:var(--swatch-light)] transition-[transform,box-shadow,opacity] hover:-translate-y-px active:translate-x-0.5 active:translate-y-0.5 dark:[background:var(--swatch-dark)] ${selected ? 'shadow-neo' : 'shadow-neo-sm opacity-90 hover:opacity-100'}`}
            style={
              {
                '--swatch-light': ACCENTS[id].light.accent,
                '--swatch-dark': ACCENTS[id].dark.accent,
              } as CSSProperties
            }
          >
            {selected ? (
              <IconCheck size={18} stroke={3} aria-hidden="true" className="text-on-accent" />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
