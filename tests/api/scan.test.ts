// The /api/scan endpoint, with the sign-in check, the daily count and Claude stubbed out.

import { describe, expect, test, vi } from "vitest";
import { CATEGORY_IDS, DAILY_SCANS, handleScan, readInput, tidyResult, type ScanDeps, type ScanResult } from "../../api/scan";
import { CATEGORIES } from "../../src/config";

const RECEIPT: ScanResult = {
  kind: "receipt",
  merchant: "Lula Cafe",
  date: "2026-03-14",
  currency: "USD",
  totalCents: 4560,
  category: "food",
  items: [{ name: "Burger", amountCents: 1800 }],
  adjustments: [{ name: "Tip", amountCents: 760 }],
};

function deps(overrides: Partial<ScanDeps> = {}): ScanDeps {
  return {
    apiKey: "test-key",
    verifyUser: vi.fn(async (token: string) => {
      if (token !== "good") throw new Error("bad token");
      return "maya";
    }),
    takeScan: vi.fn(async () => 12),
    extract: vi.fn(async () => RECEIPT),
    ...overrides,
  };
}

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const TODAY = new Date().toISOString().slice(0, 10);

function post(body: unknown, token: string | null = "good"): Request {
  return new Request("http://localhost/api/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const upload = { mediaType: "image/png", data: PNG, today: TODAY };

describe("handleScan", () => {
  test("reads the file and says how many scans are left today", async () => {
    const d = deps();
    const res = await handleScan(post(upload), d);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ...RECEIPT, remaining: 12 });
    expect(d.takeScan).toHaveBeenCalledWith("maya", "good");
    expect(d.extract).toHaveBeenCalledWith({ mediaType: "image/png", data: PNG, today: TODAY }, "test-key");
  });

  test("only for signed-in people", async () => {
    const d = deps();
    expect((await handleScan(post(upload, null), d)).status).toBe(401);
    expect((await handleScan(post(upload, "forged"), d)).status).toBe(401);
    expect(d.takeScan).not.toHaveBeenCalled();
    expect(d.extract).not.toHaveBeenCalled();
  });

  test("says so when the server has no API key, without counting a scan", async () => {
    const d = deps({ apiKey: undefined });
    const res = await handleScan(post(upload), d);
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/isn't set up/);
    expect(d.takeScan).not.toHaveBeenCalled();
  });

  test.each([
    ["not JSON", "{oops"],
    ["no file", { today: TODAY }],
    ["an unsupported type", { ...upload, mediaType: "text/html" }],
    ["data that isn't base64", { ...upload, data: "<script>" }],
  ])("turns away %s", async (_, body) => {
    const d = deps();
    const res = await handleScan(post(body), d);
    expect(res.status).toBe(400);
    expect(d.takeScan).not.toHaveBeenCalled();
  });

  test("turns away a file that's too big", async () => {
    const res = await handleScan(post({ ...upload, data: "A".repeat(4_500_000) }), deps());
    expect(res.status).toBe(413);
  });

  test("stops at the daily limit, without calling Claude", async () => {
    const d = deps({ takeScan: vi.fn(async () => null) });
    const res = await handleScan(post(upload), d);
    expect(res.status).toBe(429);
    expect((await res.json()).error).toContain(String(DAILY_SCANS));
    expect(d.extract).not.toHaveBeenCalled();
  });

  test("fails safe when the count can't be kept", async () => {
    const d = deps({ takeScan: vi.fn(async () => Promise.reject(new Error("rules not deployed"))) });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await handleScan(post(upload), d)).status).toBe(503);
    expect(d.extract).not.toHaveBeenCalled();
  });

  test("a failed read is a plain message, not a stack trace", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await handleScan(post(upload), deps({ extract: vi.fn(async () => Promise.reject(new Error("boom"))) }));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: expect.stringMatching(/Couldn't read that file/) });
  });

  test("only POST", async () => {
    expect((await handleScan(new Request("http://localhost/api/scan"), deps())).status).toBe(405);
  });
});

describe("readInput", () => {
  test("keeps the person's own date unless it's implausible", () => {
    const now = new Date("2026-12-11T23:30:00Z");
    expect(readInput({ ...upload, today: "2026-12-12" }, now)?.today).toBe("2026-12-12"); // already tomorrow in Tokyo
    expect(readInput({ ...upload, today: "2026-12-10" }, now)?.today).toBe("2026-12-10");
    expect(readInput({ ...upload, today: "2027-06-01" }, now)?.today).toBe("2026-12-11");
    expect(readInput({ ...upload, today: "yesterday" }, now)?.today).toBe("2026-12-11");
  });

  test("accepts PDFs", () => {
    expect(readInput({ ...upload, mediaType: "application/pdf" })?.mediaType).toBe("application/pdf");
  });
});

describe("tidyResult", () => {
  const today = "2026-12-11";

  test("a receipt: moves discounts out of the items and keeps amounts in range", () => {
    expect(
      tidyResult(
        {
          kind: "receipt",
          merchant: "  Lula\nCafe ",
          date: "2026-03-14",
          currency: "usd",
          total_cents: 4100,
          category: "food",
          items: [
            { name: "Burger", amount_cents: 1800 },
            { name: "Happy hour", amount_cents: -300 },
            { name: "Free water", amount_cents: 0 },
            { name: "Fries", amount_cents: 600.5 },
          ],
          adjustments: [{ label: "Tax", amount_cents: 160 }, { label: "", amount_cents: 0 }],
          transactions: [],
          reason: "",
        },
        today
      )
    ).toEqual({
      kind: "receipt",
      merchant: "Lula Cafe",
      date: "2026-03-14",
      currency: "USD",
      totalCents: 4100,
      category: "food",
      items: [{ name: "Burger", amountCents: 1800 }],
      adjustments: [
        { name: "Happy hour", amountCents: -300 },
        { name: "Tax", amountCents: 160 },
      ],
    });
  });

  test("a receipt with no readable total adds up its lines", () => {
    const r = tidyResult({ kind: "receipt", total_cents: 0, items: [{ name: "A", amount_cents: 500 }], adjustments: [{ label: "Tip", amount_cents: 100 }] }, today);
    expect(r).toMatchObject({ kind: "receipt", totalCents: 600, category: "other", date: "" });
  });

  test("drops dates in the future and nonsense categories", () => {
    const r = tidyResult({ kind: "receipt", total_cents: 500, date: "2027-01-01", category: "yachts", merchant: "X" }, today);
    expect(r).toMatchObject({ date: "", category: "other" });
  });

  test("a receipt with nothing in it is unreadable", () => {
    expect(tidyResult({ kind: "receipt", total_cents: 0, items: [] }, today).kind).toBe("unreadable");
  });

  test("transactions: keeps real ones, always positive", () => {
    const r = tidyResult(
      {
        kind: "transactions",
        currency: "USD",
        transactions: [
          { date: "2026-12-01", description: "Blue Bottle", amount_cents: -1840, direction: "out" },
          { date: "12/02", description: "Refund", amount_cents: 500, direction: "in" },
          { date: "2026-12-03", description: "", amount_cents: 100, direction: "out" },
          { date: "2026-12-03", description: "Zero", amount_cents: 0, direction: "out" },
        ],
      },
      today
    );
    expect(r).toEqual({
      kind: "transactions",
      currency: "USD",
      transactions: [
        { date: "2026-12-01", description: "Blue Bottle", amountCents: 1840, direction: "out" },
        { date: "", description: "Refund", amountCents: 500, direction: "in" },
      ],
    });
  });

  test("anything else is unreadable, with the model's reason or a plain one", () => {
    expect(tidyResult({ kind: "unreadable", reason: "The total is cut off." }, today)).toEqual({
      kind: "unreadable",
      reason: "The total is cut off.",
    });
    expect(tidyResult(null, today).kind).toBe("unreadable");
    expect(tidyResult({ kind: "poem" }, today).kind).toBe("unreadable");
  });

  test("the server's categories match the app's", () => {
    expect([...CATEGORY_IDS]).toEqual(CATEGORIES.map((c) => c.id));
  });
});
