import { Switch as BaseSwitch } from '@base-ui/react/switch';
import type { ComponentProps } from 'react';

/**
 * On/off switch. 44x24 track with a 2px border leaves a 40px inner width: the 16px thumb sits 2px from
 * either edge (margin 2px off, shifted 20px on). The thumb is always white so it reads on orange and on dark.
 */
export function Switch({ className = '', ...props }: ComponentProps<typeof BaseSwitch.Root>) {
  return (
    <BaseSwitch.Root
      {...props}
      className={`inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-line bg-sunken transition-colors data-[checked]:bg-accent data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 ${className as string}`}
    >
      <BaseSwitch.Thumb className="ml-0.5 block size-4 rounded-full border-2 border-line bg-white transition-transform data-[checked]:translate-x-5" />
    </BaseSwitch.Root>
  );
}
