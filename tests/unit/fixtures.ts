import type { Bill } from "../../src/lib/types";

const t = new Date("2026-03-14T20:00:00");

export function bill(overrides: Partial<Bill> = {}): Bill {
  return {
    id: "b1",
    title: "Dinner",
    category: "food",
    date: "2026-03-14",
    totalCents: 3000,
    createdBy: "maya",
    createdByName: "Maya",
    participantIds: ["maya", "theo", "sam"],
    shares: {
      maya: { name: "Maya", username: "maya", amountCents: 1000 },
      theo: { name: "Theo", username: "theo", amountCents: 1000 },
      sam: { name: "Sam", username: "sam", amountCents: 1000 },
    },
    paid: { maya: t },
    tags: [],
    createdAt: t,
    ...overrides,
  };
}
