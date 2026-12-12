import { categoryById } from "../config";
import { formatBillDate, hasPaid, paidCount } from "../lib/bills";
import type { Bill } from "../lib/types";
import type { CSSProperties } from "react";

export function CategoryDot({ category }: { category: string }) {
  const cat = categoryById(category);
  return <span className="cat-dot" style={{ "--cat": `var(--cat-${cat.id})` } as CSSProperties} />;
}

/** One segment per person, sized by their share, filled once they've paid. */
export function SplitBar({ bill }: { bill: Pick<Bill, "participantIds" | "paid" | "shares" | "createdBy"> }) {
  const n = bill.participantIds.length;
  return (
    <span className="split-bar" role="img" aria-label={`${paidCount(bill)} of ${n} paid`}>
      {bill.participantIds.map((id) => (
        <span
          key={id}
          className={`split-seg${hasPaid(bill, id) ? " is-paid" : ""}`}
          style={{ flexGrow: Math.max(bill.shares[id]?.amountCents ?? 0, 1) }}
        />
      ))}
    </span>
  );
}

/**
 * A bill's date as a small ledger tile, tinted with its category. Screen readers get the
 * full date and category instead.
 */
export function DateTile({ date, category }: { date: string; category: string }) {
  const cat = categoryById(category);
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const month = new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short" });
  const thisYear = y === new Date().getFullYear();
  return (
    <span className="date-tile" style={{ "--cat": `var(--cat-${cat.id})` } as CSSProperties}>
      <span className="date-tile-month" aria-hidden="true">
        {month}
        {!thisYear && ` ’${String(y).slice(-2)}`}
      </span>
      <span className="date-tile-day" aria-hidden="true">
        {d}
      </span>
      <span className="visually-hidden">
        {formatBillDate(date)}, {cat.label}.
      </span>
    </span>
  );
}

export function Loading({ message = "Loading your bills…" }: { message?: string }) {
  return (
    <p className="loading" role="status">
      {message}
    </p>
  );
}

export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
      <path d="M7 3h18v26l-3-2-3 2-3-2-3 2-3-2-3 2z" fill="currentColor" />
      <path d="M16 7v15" stroke="var(--paper)" strokeWidth="2" strokeDasharray="2.2 2.2" />
    </svg>
  );
}

export function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?"
  );
}

/** A stable hue per name, so the same person always gets the same color. */
export function hueOf(name: string): CSSProperties {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return { "--hue": Math.abs(hash) % 360 } as CSSProperties;
}

export function Avatar({ name, size = "small" }: { name: string; size?: "small" | "large" }) {
  return (
    <span className={`avatar avatar-${size}`} style={hueOf(name)} aria-hidden="true">
      {initialsOf(name)}
    </span>
  );
}
