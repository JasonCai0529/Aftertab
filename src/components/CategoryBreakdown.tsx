import type { CSSProperties } from "react";
import { CATEGORIES } from "../config";
import { formatCents } from "../lib/money";
import { CategoryDot } from "./bits";

/** Your share by category: one strip of tape, cut by category, with a legend under it. */
export function CategoryBreakdown({ byCategory, totalCents }: { byCategory: Record<string, number>; totalCents: number }) {
  if (!totalCents) {
    return <p className="empty">Once you're on a bill, your share shows up here by category.</p>;
  }

  const entries = CATEGORIES.map((c) => ({ ...c, cents: byCategory[c.id] ?? 0 }))
    .filter((e) => e.cents > 0)
    .sort((a, b) => b.cents - a.cents);
  const pct = (cents: number) => (cents / totalCents) * 100;

  return (
    <div className="breakdown">
      <p className="breakdown-total">
        <strong>{formatCents(totalCents)}</strong> your share in all
      </p>
      <div className="tape" role="img" aria-label="Your share by category">
        {entries.map((e) => (
          <span
            key={e.id}
            className="tape-seg"
            style={{ flexGrow: e.cents, "--cat": `var(--cat-${e.id})` } as CSSProperties}
            title={`${e.label}: ${formatCents(e.cents)}`}
          />
        ))}
      </div>
      <ul className="legend">
        {entries.map((e) => (
          <li key={e.id}>
            <CategoryDot category={e.id} />
            <span className="legend-label">{e.label}</span>
            <span className="legend-pct">{pct(e.cents) < 1 ? "<1" : Math.round(pct(e.cents))}%</span>
            <span className="legend-amt">{formatCents(e.cents)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
