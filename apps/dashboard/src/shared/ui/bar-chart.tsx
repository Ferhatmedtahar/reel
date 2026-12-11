import { bucketLabel, formatNumber } from '../format.ts';

interface Props {
  /** Accessible summary, e.g. "Pageviews per day". */
  label: string;
  points: { key: string; value: number }[];
}

const W = 600;
const H = 140;
const GAP = 2;

/**
 * A small bar chart in plain SVG (a charting library would triple the bundle). Bars are a quiet
 * ink; the busiest bar is the one thing that gets the accent, with a glow. Each bar has a tooltip and the whole
 * chart is described to screen readers.
 */
export function BarChart({ label, points }: Props) {
  const max = Math.max(1, ...points.map((p) => p.value));
  const peak = points.findIndex((p) => p.value === max && max > 0);
  const barW = Math.max(1, (W - GAP * (points.length - 1)) / Math.max(points.length, 1));
  const first = points[0];
  const last = points.at(-1);
  return (
    <figure className="m-0">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${label}. Highest: ${formatNumber(max)}.`}
        className="h-36 w-full"
      >
        {points.map((p, i) => {
          const h = p.value === 0 ? 1 : Math.max(2, (p.value / max) * (H - 4));
          return (
            <rect
              key={p.key}
              x={i * (barW + GAP)}
              y={H - h}
              width={barW}
              height={h}
              rx={1.5}
              className={
                i === peak
                  ? 'fill-accent [filter:drop-shadow(0_0_6px_var(--glow))]'
                  : 'fill-ink opacity-30'
              }
            >
              <title>{`${bucketLabel(p.key)}: ${formatNumber(p.value)}`}</title>
            </rect>
          );
        })}
      </svg>
      {first && last ? (
        <figcaption className="mt-2 flex justify-between text-xs text-muted">
          <span>{bucketLabel(first.key)}</span>
          <span>{bucketLabel(last.key)}</span>
        </figcaption>
      ) : null}
    </figure>
  );
}
