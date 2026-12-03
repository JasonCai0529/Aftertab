import { describe, expect, test } from "vitest";
import {
  buildSplit,
  formatBillDate,
  hasPaid,
  isSettled,
  isValidISODate,
  matchesSearch,
  sortBills,
  statusFor,
  summarize,
  todayISO,
} from "../../src/lib/bills";
import { bill } from "./fixtures";

test("a pending server timestamp still counts as paid", () => {
  expect(hasPaid(bill({ paid: { theo: null } }), "theo")).toBe(true);
  expect(hasPaid(bill(), "theo")).toBe(false);
});

test("statusFor depends on who is looking", () => {
  const b = bill();
  expect(statusFor(b, "maya")).toBe("waiting");
  expect(statusFor(b, "theo")).toBe("topay");

  const paidByTheo = bill({ paid: { maya: null, theo: null } });
  expect(statusFor(paidByTheo, "theo")).toBe("done");
  expect(statusFor(paidByTheo, "maya")).toBe("waiting");

  const settled = bill({ paid: { maya: null, theo: null, sam: null } });
  expect(isSettled(settled)).toBe(true);
  expect(statusFor(settled, "maya")).toBe("done");
});

test("summarize totals what you owe and what you're owed", () => {
  const bills = [
    bill(), // Maya is owed 20.00 by Theo and Sam
    bill({
      id: "b2",
      category: "housing",
      createdBy: "theo",
      createdByName: "Theo",
      paid: { theo: null },
      shares: {
        maya: { name: "Maya", username: "maya", amountCents: 4500 },
        theo: { name: "Theo", username: "theo", amountCents: 4500 },
        sam: { name: "Sam", username: "sam", amountCents: 1000 },
      },
    }),
  ];
  const s = summarize(bills, "maya");
  expect(s.owedToYou).toBe(2000);
  expect(s.youOwe).toBe(4500);
  expect(s.shareTotal).toBe(5500);
  expect(s.byCategory).toEqual({ food: 1000, housing: 4500 });
});

test("sortBills puts the newest first and unsaved bills at the top", () => {
  const older = bill({ id: "old", date: "2026-01-01" });
  const newer = bill({ id: "new", date: "2026-03-20" });
  const sameDayPending = bill({ id: "pending", date: "2026-03-20", createdAt: null });
  expect(sortBills([older, newer, sameDayPending]).map((b) => b.id)).toEqual(["pending", "new", "old"]);
});

test("dates are shown in local time without shifting a day", () => {
  const now = new Date(2026, 5, 1);
  expect(formatBillDate("2026-03-14", now)).toBe("Mar 14");
  expect(formatBillDate("2025-12-31", now)).toBe("Dec 31, 2025");
  expect(todayISO(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
});

test("isValidISODate rejects impossible dates", () => {
  expect(isValidISODate("2026-02-28")).toBe(true);
  expect(isValidISODate("2028-02-29")).toBe(true);
  expect(isValidISODate("2026-02-30")).toBe(false);
  expect(isValidISODate("2026-13-01")).toBe(false);
  expect(isValidISODate("26-1-1")).toBe(false);
});

describe("matchesSearch", () => {
  const b = bill({ title: "Friday dinner at Lula's" });
  test("matches title, people and category, ignoring case", () => {
    expect(matchesSearch(b, "")).toBe(true);
    expect(matchesSearch(b, "lula")).toBe(true);
    expect(matchesSearch(b, "THEO")).toBe(true);
    expect(matchesSearch(b, "@sam")).toBe(true);
    expect(matchesSearch(b, "food", "Food & drink")).toBe(true);
  });
  test("every word has to match", () => {
    expect(matchesSearch(b, "dinner theo")).toBe(true);
    expect(matchesSearch(b, "dinner priya")).toBe(false);
  });
});

const me = { uid: "me", username: "me", displayName: "Me" };
const people = [me, { ...me, uid: "a" }, { ...me, uid: "b" }];

describe("buildSplit", () => {
  test("divides evenly and reports the range", () => {
    const r = buildSplit({ totalText: "10", people, mode: "equal" });
    expect(r.problem).toBeNull();
    expect(r.shares.map((s) => s.amountCents)).toEqual([334, 333, 333]);
    expect(r.note).toBe("$3.33 to $3.34 each");
  });

  test("checks custom amounts add up", () => {
    const base = { totalText: "30", people, mode: "custom" as const };
    expect(buildSplit({ ...base, customText: { me: "10", a: "10" } }).problem).toMatch(
      /Enter an amount for everyone/
    );
    expect(buildSplit({ ...base, customText: { me: "10", a: "10", b: "5" } }).problem).toBe(
      "$5.00 still to assign."
    );
    expect(buildSplit({ ...base, customText: { me: "10", a: "10", b: "15" } }).problem).toBe(
      "Shares are $5.00 over the total."
    );
    const ok = buildSplit({ ...base, customText: { me: "5", a: "20", b: "5" } });
    expect(ok.problem).toBeNull();
    expect(ok.shares.map((s) => s.amountCents)).toEqual([500, 2000, 500]);
  });

  test("rejects bad totals and lonely bills", () => {
    expect(buildSplit({ totalText: "", people, mode: "equal" }).problem).toMatch(/bill total/);
    expect(buildSplit({ totalText: "0", people, mode: "equal" }).problem).toMatch(/bill total/);
    expect(buildSplit({ totalText: "200000", people, mode: "equal" }).problem).toMatch(/limited/);
    expect(buildSplit({ totalText: "10", people: [me], mode: "equal" }).problem).toMatch(
      /at least one other person/
    );
    expect(buildSplit({ totalText: "0.02", people, mode: "equal" }).problem).toMatch(/more than \$0/);
  });

  test("caps the number of people", () => {
    const crowd = Array.from({ length: 21 }, (_, i) => ({ ...me, uid: `p${i}` }));
    expect(buildSplit({ totalText: "100", people: crowd, mode: "equal" }).problem).toMatch(/up to 20/);
  });
});
