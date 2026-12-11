import { Switch as BaseSwitch } from '@base-ui/react/switch';
import type { ComponentProps } from 'react';

/**
 * On/off switch. 36x20 track, 1px border (34px inner): the 14px thumb sits 2px from either edge
 * (margin 2px off, shifted 14px on). On = accent with a soft glow; the thumb is white in both modes.
 */
export function Switch({ className = '', ...props }: ComponentProps<typeof BaseSwitch.Root>) {
  return (
    <BaseSwitch.Root
      {...props}
      className={`inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-line-strong bg-sunken transition-[background-color,border-color,box-shadow] data-[checked]:border-transparent data-[checked]:bg-accent data-[checked]:shadow-[0_0_14px_-2px_var(--glow)] data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 ${className as string}`}
    >
      <BaseSwitch.Thumb className="ml-0.5 block size-3.5 rounded-full bg-muted shadow-sm transition-[transform,background-color] data-[checked]:translate-x-4 data-[checked]:bg-white" />
    </BaseSwitch.Root>
  );
}
