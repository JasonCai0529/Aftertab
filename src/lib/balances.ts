// Who owes whom, person by person. Pure, so it is unit-testable.
//
// Money only moves between the person who added a bill and each other person on it,
// so a bill only affects your balance with someone if one of you added it.

import { hasPaid, shareOf, sortBills } from "./bills";
import type { Bill } from "./types";

export interface PersonBalance {
  uid: string;
  name: string;
  username: string;
  /** What they owe you on bills you added and they haven't paid. */
  theyOwe: number;
  /** What you owe them on bills they added and you haven't paid. */
  youOwe: number;
  /** theyOwe - youOwe: positive means they owe you overall. */
  net: number;
  /** Every bill you're both on, newest first. */
  bills: Bill[];
  /** Bills with an unpaid share between the two of you. */
  openBills: Bill[];
}

/** The unpaid share, if any, between `uid` and `other` on one bill. */
export function openDebt(bill: Bill, uid: string, other: string): { debtor: string; cents: number } | null {
  if (bill.createdBy === uid && bill.participantIds.includes(other) && !hasPaid(bill, other)) {
    return { debtor: other, cents: shareOf(bill, other) };
  }
  if (bill.createdBy === other && bill.participantIds.includes(uid) && !hasPaid(bill, uid)) {
    return { debtor: uid, cents: shareOf(bill, uid) };
  }
  return null;
}

export function balancesFor(bills: Bill[], uid: string): PersonBalance[] {
  const people = new Map<string, PersonBalance>();

  for (const bill of sortBills(bills)) {
    if (!bill.participantIds.includes(uid)) continue;
    for (const other of bill.participantIds) {
      if (other === uid) continue;
      const share = bill.shares[other];
      let person = people.get(other);
      if (!person) {
        person = {
          uid: other,
          name: share?.name ?? "Unknown",
          username: share?.username ?? "",
          theyOwe: 0,
          youOwe: 0,
          net: 0,
          bills: [],
          openBills: [],
        };
        people.set(other, person);
      }
      person.bills.push(bill);
      const debt = openDebt(bill, uid, other);
      if (debt) {
        person.openBills.push(bill);
        if (debt.debtor === other) person.theyOwe += debt.cents;
        else person.youOwe += debt.cents;
      }
    }
  }

  const list = [...people.values()];
  for (const p of list) p.net = p.theyOwe - p.youOwe;
  // Open balances first, largest first; then everyone else by name.
  return list.sort(
    (a, b) =>
      Number(b.openBills.length > 0) - Number(a.openBills.length > 0) ||
      Math.abs(b.net) - Math.abs(a.net) ||
      a.name.localeCompare(b.name)
  );
}

/**
 * The payments to record to settle up with `other`: each open bill between you, with the
 * share to mark paid. You can mark your own share, and anyone's share on bills you added,
 * so every one of these is something the signed-in user is allowed to do.
 */
export function settleUpPlan(bills: Bill[], uid: string, other: string): { billId: string; payer: string }[] {
  return bills
    .map((bill) => ({ bill, debt: openDebt(bill, uid, other) }))
    .filter((x) => x.debt !== null)
    .map(({ bill, debt }) => ({ billId: bill.id, payer: debt!.debtor }));
}

/** People you've split bills with, most recent first, for quick picks on the new-bill form. */
export function recentPeople(bills: Bill[], uid: string, limit = 8) {
  const seen = new Map<string, { uid: string; username: string; displayName: string }>();
  for (const bill of sortBills(bills)) {
    if (!bill.participantIds.includes(uid)) continue;
    for (const id of bill.participantIds) {
      const share = bill.shares[id];
      if (id === uid || seen.has(id) || !share) continue;
      seen.set(id, { uid: id, username: share.username, displayName: share.name });
    }
  }
  return [...seen.values()].slice(0, limit);
}
