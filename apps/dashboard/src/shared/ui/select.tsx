import { Select as BaseSelect } from '@base-ui/react/select';
import { IconCheck, IconChevronDown } from '@tabler/icons-react';

export interface SelectOption<V extends string> {
  value: V;
  label: string;
}

interface Props<V extends string> {
  /** Accessible name; the trigger shows the chosen option, not this text. */
  label: string;
  value: V;
  options: readonly SelectOption<V>[];
  onValueChange: (value: V) => void;
  className?: string;
}

/**
 * Styled dropdown on Base UI's Select, so the open list matches the rest of the UI
 * (a native `<select>` list is drawn by the browser and ignores our tokens).
 */
export function Select<V extends string>({
  label,
  value,
  options,
  onValueChange,
  className = '',
}: Props<V>) {
  return (
    <BaseSelect.Root
      items={options}
      value={value}
      onValueChange={(v) => {
        if (v !== null) onValueChange(v);
      }}
    >
      <BaseSelect.Trigger
        aria-label={label}
        className={`field inline-flex h-9 max-w-64 items-center justify-between gap-2 px-3 text-sm font-medium data-[popup-open]:border-accent data-[popup-open]:shadow-[0_0_0_3px_var(--glow-soft)] ${className}`}
      >
        <BaseSelect.Value className="truncate" />
        <BaseSelect.Icon className="shrink-0 text-muted">
          <IconChevronDown size={16} stroke={1.75} aria-hidden="true" />
        </BaseSelect.Icon>
      </BaseSelect.Trigger>
      <BaseSelect.Portal>
        <BaseSelect.Positioner
          alignItemWithTrigger={false}
          sideOffset={6}
          align="start"
          className="z-50 outline-none"
        >
          <BaseSelect.Popup className="max-h-[min(20rem,var(--available-height))] min-w-[var(--anchor-width)] max-w-80 overflow-y-auto rounded-xl bg-raised p-1 text-ink shadow-popup outline-none">
            <BaseSelect.List>
              {options.map((o) => (
                <BaseSelect.Item
                  key={o.value}
                  value={o.value}
                  className="flex cursor-default select-none items-center gap-2 rounded-md px-2.5 py-1.5 text-sm outline-none data-[highlighted]:bg-sunken data-[selected]:font-medium"
                >
                  <BaseSelect.ItemIndicator className="shrink-0 text-accent-ink">
                    <IconCheck size={14} stroke={2} aria-hidden="true" />
                  </BaseSelect.ItemIndicator>
                  <BaseSelect.ItemText className="truncate">{o.label}</BaseSelect.ItemText>
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}
