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
      className={`flex min-h-24 flex-col justify-between gap-1 rounded-xl border-2 border-line bg-raised p-4 shadow-neo transition-[transform,box-shadow] ${info ? 'cursor-help hover:-translate-x-px hover:-translate-y-px hover:shadow-[4px_4px_0_0_var(--shadow-color)]' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted">{label}</span>
        {IconCmp ? (
          <span
            className={`flex size-7 items-center justify-center rounded-lg border border-line ${alert ? 'bg-accent text-on-accent' : 'bg-accent-soft text-accent-ink'}`}
          >
            <IconCmp size={16} stroke={2} aria-hidden="true" />
          </span>
        ) : null}
      </div>
      <span
        className={`text-2xl font-bold tabular-nums tracking-tight ${alert ? 'text-accent-ink' : ''}`}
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
      className="min-h-24 animate-pulse rounded-xl border-2 border-line/30 bg-raised"
      aria-hidden="true"
    />
  );
}
