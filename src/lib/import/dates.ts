// Reading dates the way bank exports write them. Pure, so it's unit-tested.

import { isValidISODate } from "../bills";

/** How to read 03/04/2026: March 4 ("mdy", the US way) or 3 April ("dmy"). */
export type DateOrder = "mdy" | "dmy";

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

function month(name: string): number | null {
  const key = name.toLowerCase().replace(/\.$/, "");
  return MONTHS[key] ?? MONTHS[key.slice(0, 3)] ?? null;
}

function year(text: string): number {
  const y = Number(text);
  return text.length === 2 ? 2000 + y : y;
}

function iso(y: number, m: number, d: number): string | null {
  const pad = (n: number) => String(n).padStart(2, "0");
  const value = `${String(y).padStart(4, "0")}-${pad(m)}-${pad(d)}`;
  return isValidISODate(value) && y >= 1990 && y <= 2100 ? value : null;
}

/**
 * Reads a date like 2026-03-14, 20260314, 03/14/2026, 14.03.26, 14 Mar 2026,
 * Mar 14, 2026 or "Sat, Mar 14 2026" (anything after the date, like a time, is ignored).
 * Returns YYYY-MM-DD, or null.
 */
export function parseDate(text: unknown, order: DateOrder = "mdy"): string | null {
  const s = String(text ?? "")
    .trim()
    .replace(/^[A-Za-z]{3,9}\.?,\s*(?=[A-Za-z\d])/, ""); // a leading weekday: "Sat, "
  let m: RegExpExecArray | null;

  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(s))) return iso(+m[1]!, +m[2]!, +m[3]!);
  if ((m = /^(\d{4})(\d{2})(\d{2})(?!\d{1,3}(?:\D|$))/.exec(s))) return iso(+m[1]!, +m[2]!, +m[3]!);
  if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/.exec(s))) {
    const [a, b] = [+m[1]!, +m[2]!];
    return order === "dmy" ? iso(year(m[3]!), b, a) : iso(year(m[3]!), a, b);
  }
  if ((m = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3,9}\.?),?[\s-]+(\d{4}|\d{2})(?!\d)/.exec(s))) {
    const mon = month(m[2]!);
    return mon ? iso(year(m[3]!), mon, +m[1]!) : null;
  }
  if ((m = /^([A-Za-z]{3,9}\.?)[\s-]+(\d{1,2})(?:st|nd|rd|th)?,?[\s-]+(\d{4})(?!\d)/.exec(s))) {
    const mon = month(m[1]!);
    return mon ? iso(+m[3]!, mon, +m[2]!) : null;
  }
  return null;
}

/**
 * Decides how to read a column of dates like 03/04/2026. A first number over 12 can only
 * be a day, and so can a second number over 12. With no evidence either way, the US order.
 */
export function detectDateOrder(values: string[]): DateOrder {
  let dmy = 0;
  let mdy = 0;
  for (const v of values) {
    const m = /^\s*(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/.exec(v);
    if (!m) continue;
    if (+m[1]! > 12) dmy++;
    if (+m[2]! > 12) mdy++;
  }
  return dmy > mdy ? "dmy" : "mdy";
}
