import { CATEGORIES } from "../config";
import { formatCents } from "../lib/money";
import { CategoryDot } from "./bits";

// Circle with circumference 100, so dash lengths read as percentages.
const R = 15.9155;

export function CategoryDonut({ byCategory, totalCents }: { byCategory: Record<string, number>; totalCents: number }) {
  if (!totalCents) {
    return <p className="empty">Once you're on a bill, your share shows up here by category.</p>;
  }

  const entries = CATEGORIES.map((c) => ({ ...c, cents: byCategory[c.id] ?? 0 }))
    .filter((e) => e.cents > 0)
    .sort((a, b) => b.cents - a.cents);

  const gap = entries.length > 1 ? 0.8 : 0;
  let start = 0;
  const segments = entries.map((e) => {
    const pct = (e.cents / totalCents) * 100;
    // stroke-dashoffset of 25 starts the ring at 12 o'clock.
    const seg = (
      <circle
        key={e.id}
        cx="21"
        cy="21"
        r={R}
        fill="none"
        stroke={`var(--cat-${e.id})`}
        strokeWidth="5"
        strokeDasharray={`${Math.max(pct - gap, 0.01)} ${100 - pct + gap}`}
        strokeDashoffset={25 - start}
      >
        <title>
          {e.label}: {formatCents(e.cents)}
        </title>
      </circle>
    );
    start += pct;
    return seg;
  });

  return (
    <div className="donut">
      <svg viewBox="0 0 42 42" role="img" aria-label="Your share by category">
        {segments}
        <text x="21" y="20.5" className="donut-total">
          {formatCents(totalCents)}
        </text>
        <text x="21" y="25.5" className="donut-caption">
          your share
        </text>
      </svg>
      <ul className="legend">
        {entries.map((e) => (
          <li key={e.id}>
            <CategoryDot category={e.id} />
            <span className="legend-label">{e.label}</span>
            <span className="legend-pct">{Math.round((e.cents / totalCents) * 100)}%</span>
            <span className="legend-amt">{formatCents(e.cents)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
