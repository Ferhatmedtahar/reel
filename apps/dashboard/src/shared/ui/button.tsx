import { Button as BaseButton } from '@base-ui/react/button';
import type { ComponentProps } from 'react';

type Variant = 'primary' | 'quiet';

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent hover:brightness-105',
  quiet: 'bg-raised text-ink hover:bg-sunken',
};

interface Props extends ComponentProps<typeof BaseButton> {
  variant?: Variant;
}

/** Inked border + hard shadow; the shadow collapses on press so the button looks pushed in. */
export function Button({ variant = 'quiet', className = '', ...props }: Props) {
  return (
    <BaseButton
      {...props}
      className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border-2 border-line px-3.5 text-sm font-semibold shadow-neo-sm transition-[transform,box-shadow,background-color] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-50 disabled:shadow-none ${variants[variant]} ${className as string}`}
    />
  );
}
