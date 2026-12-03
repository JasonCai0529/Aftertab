import { describe, expect, test } from "vitest";
import { centsToInput, formatCents, parseCents, splitEvenly } from "../../src/lib/money";

describe("parseCents", () => {
  test("reads common ways of typing money", () => {
    expect(parseCents("12")).toBe(1200);
    expect(parseCents("12.5")).toBe(1250);
    expect(parseCents("12.05")).toBe(1205);
    expect(parseCents("$1,234.56")).toBe(123456);
    expect(parseCents("  0.99 ")).toBe(99);
    expect(parseCents("0.1")).toBe(10);
    expect(parseCents("12.")).toBe(1200);
  });

  test.each(["", "abc", "1.234", "-5", "1e3", ".5", "1.2.3", null, undefined])("rejects %j", (bad) => {
    expect(parseCents(bad)).toBeNull();
  });
});

describe("splitEvenly", () => {
  test("gives the extra cents to the first people", () => {
    expect(splitEvenly(1000, 3)).toEqual([334, 333, 333]);
    expect(splitEvenly(8640, 4)).toEqual([2160, 2160, 2160, 2160]);
    expect(splitEvenly(5, 3)).toEqual([2, 2, 1]);
    expect(splitEvenly(100, 0)).toEqual([]);
  });

  test("never loses or invents a cent", () => {
    for (let total = 1; total < 500; total += 7) {
      for (let n = 1; n <= 9; n++) {
        const parts = splitEvenly(total, n);
        expect(parts.reduce((a, b) => a + b, 0)).toBe(total);
        expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
      }
    }
  });
});

test("formatCents formats as US dollars", () => {
  expect(formatCents(123456)).toBe("$1,234.56");
  expect(formatCents(5)).toBe("$0.05");
});

test("centsToInput round-trips through parseCents", () => {
  for (const cents of [0, 5, 99, 1250, 123456]) {
    expect(parseCents(centsToInput(cents))).toBe(cents);
  }
});
