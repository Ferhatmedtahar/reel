import { Button as BaseButton } from '@base-ui/react/button';
import type { ComponentProps } from 'react';

type Variant = 'primary' | 'quiet';

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent hover:brightness-95 active:brightness-90',
  quiet: 'bg-raised text-ink hover:bg-sunken active:bg-sunken',
};

interface Props extends ComponentProps<typeof BaseButton> {
  variant?: Variant;
}

export function Button({ variant = 'quiet', className = '', ...props }: Props) {
  return (
    <BaseButton
      {...props}
      className={`inline-flex h-9 items-center justify-center rounded-lg px-3.5 text-sm font-medium transition-colors disabled:opacity-50 ${variants[variant]} ${className as string}`}
    />
  );
}
