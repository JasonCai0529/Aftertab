import { expect, test } from "vitest";
import { balancesFor, openDebt, recentPeople, settleUpPlan } from "../../src/lib/balances";
import { bill } from "./fixtures";

// Maya added dinner (Theo and Sam owe her 10 each).
// Theo added groceries (Maya owes him 25, Sam already paid him).
// Sam added a cab with Theo only: nothing to do with Maya.
const bills = [
  bill({ id: "dinner" }),
  bill({
    id: "groceries",
    date: "2026-03-15",
    createdBy: "theo",
    createdByName: "Theo",
    totalCents: 6000,
    shares: {
      maya: { name: "Maya", username: "maya", amountCents: 2500 },
      theo: { name: "Theo", username: "theo", amountCents: 2500 },
      sam: { name: "Sam", username: "sam", amountCents: 1000 },
    },
    paid: { theo: null, sam: null },
  }),
  bill({
    id: "cab",
    date: "2026-03-16",
    createdBy: "sam",
    createdByName: "Sam",
    participantIds: ["sam", "theo"],
    shares: {
      sam: { name: "Sam", username: "sam", amountCents: 700 },
      theo: { name: "Theo", username: "theo", amountCents: 700 },
    },
    paid: { sam: null },
  }),
];

test("openDebt only counts bills one of the two added", () => {
  expect(openDebt(bills[0]!, "maya", "theo")).toEqual({ debtor: "theo", cents: 1000 });
  expect(openDebt(bills[1]!, "maya", "theo")).toEqual({ debtor: "maya", cents: 2500 });
  expect(openDebt(bills[1]!, "maya", "sam")).toBeNull(); // Theo added it
});

test("balancesFor nets what each person owes the other", () => {
  const list = balancesFor(bills, "maya");
  const theo = list.find((p) => p.uid === "theo")!;
  expect(theo).toMatchObject({ theyOwe: 1000, youOwe: 2500, net: -1500 });
  expect(theo.openBills.map((b) => b.id)).toEqual(["groceries", "dinner"]);

  const sam = list.find((p) => p.uid === "sam")!;
  expect(sam).toMatchObject({ theyOwe: 1000, youOwe: 0, net: 1000 });
  // Bills Maya isn't on never show up.
  expect(sam.bills.map((b) => b.id)).toEqual(["groceries", "dinner"]);
  expect(list.map((p) => p.uid)).toEqual(["theo", "sam"]); // biggest open balance first
});

test("settleUpPlan marks the right person's share on each open bill", () => {
  expect(settleUpPlan(bills, "maya", "theo")).toEqual([
    { billId: "dinner", payer: "theo" },
    { billId: "groceries", payer: "maya" },
  ]);
  // Between Theo and Sam only the cab is open: Maya added dinner, and Sam already paid for groceries.
  expect(settleUpPlan(bills, "theo", "sam")).toEqual([{ billId: "cab", payer: "theo" }]);
});

test("recentPeople lists people from the newest bills first, without you", () => {
  expect(recentPeople(bills, "maya").map((p) => p.uid)).toEqual(["theo", "sam"]);
  // Theo's newest bill is the cab with Sam.
  expect(recentPeople(bills, "theo").map((p) => p.uid)).toEqual(["sam", "maya"]);
});
