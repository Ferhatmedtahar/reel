import { ThinkingOrb as Orb, type OrbState } from 'thinking-orbs';
import { useReducedMotion } from './use-reduced-motion.ts';
import { useDesignTokens } from './use-design-tokens.ts';

export type OrbMood = 'idle' | 'thinking' | 'tool' | 'writing';

/** What the assistant is doing, as one of the orb's hand-tuned states. */
const STATE: Record<OrbMood, OrbState> = {
  idle: 'breathing',
  thinking: 'solving',
  tool: 'searching',
  writing: 'composing',
};

/**
 * Our orb: `thinking-orbs` in the dashboard accent and theme. Paused when the user asks for reduced motion.
 * Decorative: the state is also announced in text by whoever renders it.
 */
export function ThinkingOrb({ mood, size = 32 }: { mood: OrbMood; size?: 20 | 32 | 64 }) {
  const tokens = useDesignTokens();
  const reduced = useReducedMotion();
  return (
    <Orb
      aria-hidden="true"
      state={STATE[mood]}
      size={size}
      theme={tokens.dark ? 'dark' : 'light'}
      color={tokens.accent}
      paused={reduced}
      style={{ width: size, height: size, flexShrink: 0 }}
    />
  );
}
