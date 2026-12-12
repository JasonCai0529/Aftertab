// Splitting a receipt by what each person had. Pure, so it's unit-tested.

import { splitEvenly } from "../money";

export interface ReceiptItem {
  id: string;
  name: string;
  /** The line's total (quantity included), always positive. */
  amountCents: number;
}

/** Who had each item, by item id. Nobody listed means everyone shared it. */
export type ItemClaims = Record<string, string[]>;

export interface ItemSplit {
  /** Each person's share, adding up to the total exactly. */
  shares: Record<string, number>;
  /** What the items add up to. */
  itemsCents: number;
  /** Everything else on the bill: tax, tip and fees, less any discounts. Can be negative. */
  extraCents: number;
  /** Someone who ends up with nothing to pay, which a bill can't have. */
  emptyUid: string | null;
}

/**
 * Shares `amount` out in proportion to `weights`, to the cent, so the parts always add back up
 * (largest remainders get the spare cents). With no weight at all, it's shared evenly.
 */
export function allocate(amount: number, weights: number[]): number[] {
  const total = weights.reduce((s, w) => s + w, 0);
  if (total <= 0) return splitEvenly(Math.abs(amount), weights.length).map((c) => Math.sign(amount) * c);
  const magnitude = Math.abs(amount);
  const exact = weights.map((w) => (magnitude * w) / total);
  const parts = exact.map(Math.floor);
  let spare = magnitude - parts.reduce((s, p) => s + p, 0);
  const order = exact.map((e, i) => ({ i, rest: e - Math.floor(e) })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of order) {
    if (spare <= 0) break;
    parts[i]!++;
    spare--;
  }
  return parts.map((p) => Math.sign(amount) * p || 0);
}

/**
 * Each person's share when everyone pays for what they had. An item shared by several people
 * is split evenly between them; tax, tip and anything else not itemized is shared in
 * proportion to what each person had.
 */
export function splitByItems(totalCents: number, items: ReceiptItem[], claims: ItemClaims, uids: string[]): ItemSplit {
  const subtotal: Record<string, number> = Object.fromEntries(uids.map((u) => [u, 0]));
  items.forEach((item, index) => {
    const claimed = (claims[item.id] ?? []).filter((u) => u in subtotal);
    const sharers = claimed.length ? claimed : uids;
    // Rotate who gets the odd cents, so they don't always land on the same person.
    splitEvenly(item.amountCents, sharers.length).forEach((cents, k) => {
      subtotal[sharers[(k + index) % sharers.length]!]! += cents;
    });
  });

  const itemsCents = items.reduce((s, i) => s + i.amountCents, 0);
  const extraCents = totalCents - itemsCents;
  const extras = allocate(extraCents, uids.map((u) => subtotal[u]!));
  const shares = Object.fromEntries(uids.map((u, i) => [u, subtotal[u]! + extras[i]!]));
  const emptyUid = uids.find((u) => shares[u]! <= 0) ?? null;
  return { shares, itemsCents, extraCents, emptyUid };
}
