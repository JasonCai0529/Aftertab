// Pure helpers for reading and building bills. No Firebase here, so they are unit-testable.

import { formatCents, parseCents, splitEvenly } from "./money";
import { MAX_PARTICIPANTS, MAX_TOTAL_CENTS } from "../config";
import type { Bill, Person } from "./types";

type BillLike = Pick<Bill, "participantIds" | "paid" | "shares" | "createdBy">;

export function hasPaid(bill: Pick<Bill, "paid">, uid: string): boolean {
  // Use key presence: a pending serverTimestamp() reads back as null locally.
  return Boolean(bill.paid) && Object.hasOwn(bill.paid, uid);
}

export function isSettled(bill: BillLike): boolean {
  return bill.participantIds.every((id) => hasPaid(bill, id));
}

export function paidCount(bill: BillLike): number {
  return bill.participantIds.filter((id) => hasPaid(bill, id)).length;
}

export function shareOf(bill: Pick<Bill, "shares">, uid: string): number {
  return bill.shares[uid]?.amountCents ?? 0;
}

export function outstandingCents(bill: BillLike): number {
  return bill.participantIds
    .filter((id) => !hasPaid(bill, id))
    .reduce((sum, id) => sum + shareOf(bill, id), 0);
}

export type BillStatus = "topay" | "waiting" | "done";

/**
 * Where a bill stands from one person's point of view:
 *   "topay"   someone else added it and you haven't paid your share
 *   "waiting" you added it and others still owe you
 *   "done"    nothing left for you to do
 */
export function statusFor(bill: BillLike, uid: string): BillStatus {
  if (bill.createdBy === uid) return isSettled(bill) ? "done" : "waiting";
  return hasPaid(bill, uid) ? "done" : "topay";
}

export interface Summary {
  youOwe: number;
  owedToYou: number;
  shareTotal: number;
  byCategory: Record<string, number>;
}

export function summarize(bills: Bill[], uid: string): Summary {
  let youOwe = 0;
  let owedToYou = 0;
  let shareTotal = 0;
  const byCategory: Record<string, number> = {};

  for (const bill of bills) {
    const mine = shareOf(bill, uid);
    shareTotal += mine;
    byCategory[bill.category] = (byCategory[bill.category] ?? 0) + mine;

    if (bill.createdBy === uid) owedToYou += outstandingCents(bill);
    else if (!hasPaid(bill, uid)) youOwe += mine;
  }

  return { youOwe, owedToYou, shareTotal, byCategory };
}

/** Newest first: by bill date, then by when it was added. */
export function sortBills<T extends Pick<Bill, "date" | "createdAt">>(bills: T[]): T[] {
  const added = (b: T) => b.createdAt?.getTime() ?? Number.MAX_SAFE_INTEGER; // pending writes are newest
  return [...bills].sort((a, b) => b.date.localeCompare(a.date) || added(b) - added(a));
}

/** Case-insensitive match on title, category, tags, and the names of everyone on the bill. */
export function matchesSearch(bill: Bill, query: string, categoryLabel = ""): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack = [
    bill.title,
    categoryLabel,
    bill.createdByName,
    ...(bill.tags ?? []).flatMap((t) => [t, `#${t}`]),
    ...Object.values(bill.shares).flatMap((s) => [s.name, s.username, `@${s.username}`]),
  ]
    .join(" ")
    .toLowerCase();
  return words.every((w) => haystack.includes(w));
}

/**
 * The bill to pay after `currentId`: the next one in the "To pay" list (same order as
 * everywhere else, newest first), wrapping around to the start. Works whether or not the
 * current bill is still unpaid, so it can be offered right after paying. `remaining` counts
 * the bills still to pay, not including the current one.
 */
export function nextToPay<T extends Bill>(
  bills: T[],
  uid: string,
  currentId: string
): { next: T | null; remaining: number } {
  const sorted = sortBills(bills);
  const here = sorted.findIndex((b) => b.id === currentId);
  const queue = sorted
    .map((bill, index) => ({ bill, index }))
    .filter(
      ({ bill }) => bill.id !== currentId && bill.participantIds.includes(uid) && statusFor(bill, uid) === "topay"
    );
  const after = queue.find(({ index }) => index > here) ?? queue[0];
  return { next: after?.bill ?? null, remaining: queue.length };
}

export function todayISO(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function isValidISODate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

export function formatBillDate(iso: string, now = new Date()): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: y === now.getFullYear() ? undefined : "numeric",
  });
}

export type SplitMode = "equal" | "custom";

export interface SplitShare extends Person {
  amountCents: number | null;
}

export interface SplitResult {
  totalCents: number | null;
  shares: SplitShare[];
  problem: string | null;
  note: string;
}

/**
 * Works out each person's share for the new-bill form.
 * @param totalText   what the user typed as the total
 * @param people      creator first
 * @param customText  uid -> typed amount (custom mode)
 */
export function buildSplit({
  totalText,
  people,
  mode,
  customText = {},
}: {
  totalText: string;
  people: Person[];
  mode: SplitMode;
  customText?: Record<string, string>;
}): SplitResult {
  const totalCents = parseCents(totalText);
  const validTotal = totalCents !== null && totalCents > 0 && totalCents <= MAX_TOTAL_CENTS;

  let amounts: (number | null)[];
  if (mode === "custom") {
    amounts = people.map((p) => parseCents(customText[p.uid] ?? ""));
  } else {
    amounts = validTotal ? splitEvenly(totalCents, people.length) : people.map(() => null);
  }
  const shares = people.map((p, i) => ({ ...p, amountCents: amounts[i] ?? null }));

  const fail = (problem: string, note = ""): SplitResult => ({ totalCents, shares, problem, note });

  if (!validTotal) {
    return fail(
      totalCents !== null && totalCents > MAX_TOTAL_CENTS
        ? `Totals are limited to ${formatCents(MAX_TOTAL_CENTS)}.`
        : "Enter the bill total, like 42.50."
    );
  }
  if (people.length < 2) return fail("Add at least one other person to split with.");
  if (people.length > MAX_PARTICIPANTS) {
    return fail(`A bill can have up to ${MAX_PARTICIPANTS} people.`);
  }

  if (mode === "custom") {
    if (amounts.some((a) => a === null)) {
      return fail("Enter an amount for everyone, like 12.50.");
    }
    const assigned = (amounts as number[]).reduce((sum, a) => sum + a, 0);
    const diff = totalCents - assigned;
    if (diff > 0) return fail(`${formatCents(diff)} still to assign.`, `${formatCents(diff)} left to assign`);
    if (diff < 0) return fail(`Shares are ${formatCents(-diff)} over the total.`, `${formatCents(-diff)} over the total`);
  }
  const known = amounts as number[];
  if (known.some((a) => a <= 0)) return fail("Everyone's share has to be more than $0.00.");

  const low = Math.min(...known);
  const high = Math.max(...known);
  const note =
    mode === "custom"
      ? "Shares add up to the total"
      : low === high
        ? `${formatCents(low)} each`
        : `${formatCents(low)} to ${formatCents(high)} each`;
  return { totalCents, shares, problem: null, note };
}
