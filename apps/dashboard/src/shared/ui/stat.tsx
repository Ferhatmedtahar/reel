interface Props {
  label: string;
  value: string;
  /** Draws the value in the accent colour. Use it only for something that needs a look (errors). */
  alert?: boolean;
  hint?: string;
}

export function Stat({ label, value, alert, hint }: Props) {
  return (
    <div className="flex min-h-24 flex-col justify-between rounded-xl bg-raised p-4">
      <span className="text-xs font-medium text-muted">{label}</span>
      <span
        className={`text-2xl font-semibold tabular-nums tracking-tight ${alert ? 'text-accent-ink' : ''}`}
      >
        {value}
      </span>
      {hint ? <span className="text-xs text-muted">{hint}</span> : null}
    </div>
  );
}

/** Same footprint as `Stat`, so nothing jumps when the numbers arrive. */
export function StatSkeleton() {
  return <div className="min-h-24 animate-pulse rounded-xl bg-raised" aria-hidden="true" />;
}
