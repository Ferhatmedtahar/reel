import { Tip } from './tooltip.tsx';
import type { Icon } from '@tabler/icons-react';

interface Props {
  label: string;
  value: string;
  /** Draws the value in the accent colour. Use it only for something that needs a look (errors). */
  alert?: boolean;
  hint?: string;
  icon?: Icon;
  /** What this number tells you. Shown as a tooltip on hover and keyboard focus. */
  info?: string;
}

export function Stat({ label, value, alert, hint, icon: IconCmp, info }: Props) {
  const card = (
    <div
      tabIndex={info ? 0 : undefined}
      className={`flex min-h-24 flex-col justify-between gap-1 rounded-xl border border-line bg-raised p-4 transition-colors ${info ? 'cursor-help hover:bg-sunken' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted">{label}</span>
        {IconCmp ? (
          <span
            className={`flex size-7 items-center justify-center rounded-lg ${alert ? 'bg-accent-soft text-accent-ink shadow-[0_0_14px_-2px_var(--glow)]' : 'text-muted'}`}
          >
            <IconCmp size={16} stroke={1.75} aria-hidden="true" />
          </span>
        ) : null}
      </div>
      <span
        className={`text-2xl font-semibold tabular-nums tracking-tight ${alert ? 'text-accent-ink' : ''}`}
      >
        {value}
      </span>
      {hint ? <span className="text-xs text-muted">{hint}</span> : null}
    </div>
  );
  return info ? <Tip content={info}>{card}</Tip> : card;
}

/** Same footprint as `Stat`, so nothing jumps when the numbers arrive. */
export function StatSkeleton() {
  return (
    <div
      className="min-h-24 animate-pulse rounded-xl border border-line bg-raised"
      aria-hidden="true"
    />
  );
}
