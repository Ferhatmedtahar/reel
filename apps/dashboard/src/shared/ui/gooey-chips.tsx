import { IconFile, IconPhoto, IconX } from '@tabler/icons-react';
import { Liquid } from 'liquid-gooey';
import { useDesignTokens } from './use-design-tokens.ts';
import { useReducedMotion } from './use-reduced-motion.ts';

export interface Chip {
  id: string;
  name: string;
  kind: 'image' | 'file';
  /** Object URL of a small preview, for images. */
  preview?: string;
}

/**
 * Attachment chips on `liquid-gooey`: a new chip melts out of its neighbour, a removed one is absorbed.
 * The liquid layer only draws the blobs; names and buttons stay crisp on top.
 */
export function GooeyChips({ chips, onRemove }: { chips: Chip[]; onRemove: (id: string) => void }) {
  const tokens = useDesignTokens();
  const reduced = useReducedMotion();
  if (chips.length === 0) return null;
  return (
    <Liquid
      blur={reduced ? 0 : 6}
      contrast={reduced ? 1 : 18}
      fill={tokens.dark ? '#1f1f24' : '#ececef'}
      className="flex flex-wrap gap-2"
      aria-label="Attachments"
      role="list"
    >
      {chips.map((c) => (
        <Liquid.Item key={c.id} transition={reduced ? { duration: 0 } : 'bouncy'} radius={8}>
          <div
            role="listitem"
            className="flex h-9 max-w-56 items-center gap-2 pl-1.5 pr-1 text-xs text-ink"
          >
            {c.preview ? (
              <img src={c.preview} alt="" className="size-6 rounded object-cover" />
            ) : c.kind === 'image' ? (
              <IconPhoto size={16} stroke={1.75} aria-hidden="true" className="text-muted" />
            ) : (
              <IconFile size={16} stroke={1.75} aria-hidden="true" className="text-muted" />
            )}
            <span className="truncate">{c.name}</span>
            <button
              type="button"
              onClick={() => onRemove(c.id)}
              aria-label={`Remove ${c.name}`}
              className="flex size-6 shrink-0 items-center justify-center rounded text-muted hover:bg-sunken hover:text-ink"
            >
              <IconX size={14} stroke={2} aria-hidden="true" />
            </button>
          </div>
        </Liquid.Item>
      ))}
    </Liquid>
  );
}
