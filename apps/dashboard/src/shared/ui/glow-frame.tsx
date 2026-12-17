import { useCallback, type ReactNode } from 'react';
import { VoiceBeam } from 'voice-glow';
import { useDesignTokens } from './use-design-tokens.ts';
import { useReducedMotion } from './use-reduced-motion.ts';

/**
 * A glow that rises from the bottom edge of its child while `active`: our use of `voice-glow`, without a
 * microphone. The level is a slow synthetic swell, so it reads as "working", not as sound. Accent-tinted,
 * follows the theme, and stays off when the user asks for reduced motion.
 */
export function GlowFrame({ active, children }: { active: boolean; children: ReactNode }) {
  const tokens = useDesignTokens();
  const reduced = useReducedMotion();
  const level = useCallback(() => {
    const t = performance.now() / 1000;
    return 0.32 + 0.18 * Math.sin(t * 1.7) + 0.08 * Math.sin(t * 4.3);
  }, []);
  const on = active && !reduced;
  return (
    <VoiceBeam
      type="default"
      level={on ? level : 0}
      active={on}
      theme={tokens.dark ? 'dark' : 'light'}
      colors={[tokens.accent, tokens.accentInk, tokens.accent]}
      strength={tokens.dark ? 0.9 : 0.7}
    >
      {children}
    </VoiceBeam>
  );
}
