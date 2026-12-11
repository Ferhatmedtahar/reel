import { Button as BaseButton } from '@base-ui/react/button';
import type { ComponentProps } from 'react';

type Variant = 'primary' | 'quiet';

const variants: Record<Variant, string> = {
  primary: 'btn-primary',
  quiet: 'btn-quiet',
};

interface Props extends ComponentProps<typeof BaseButton> {
  variant?: Variant;
}

/** Tactile button (see `btn` in index.css): sheen, edge underneath, shine on hover, sinks when pressed. */
export function Button({ variant = 'quiet', className = '', ...props }: Props) {
  return (
    <BaseButton
      {...props}
      className={`btn inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border px-3.5 text-sm font-medium ${variants[variant]} ${className as string}`}
    />
  );
}
