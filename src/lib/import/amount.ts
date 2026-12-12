// Reading money the way banks, receipts and phones write it. Pure, so it's unit-tested.

export interface ParsedAmount {
  /** Always zero or more. */
  cents: number;
  negative: boolean;
}

/**
 * Reads an amount written any common way: "$1,234.56", "-12.00", "(12.00)", "12.00-",
 * "12.50 DR", "1.234,56", "€12,50", "US$18.40", "18.40 USD". Returns null when there's
 * no number in it.
 *
 * Commas and dots: when both appear, the last one is the decimal point. A lone comma
 * followed by one or two digits ("12,50") is a decimal comma; otherwise ("1,234") it
 * separates thousands. A lone dot is a decimal point unless it appears more than once.
 */
export function parseAmount(text: unknown): ParsedAmount | null {
  let s = String(text ?? "")
    .replace(/[−‒–—﹣－]/g, "-") // the many kinds of minus
    .trim();
  if (!/\d/.test(s)) return null;

  let negative = false;
  const marker = /\s*\b(CR|DR)\.?$/i.exec(s);
  if (marker) {
    negative = marker[1]!.toUpperCase() === "DR";
    s = s.slice(0, marker.index);
  }
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  // A minus before the first digit, or after the last one ("12.00-").
  const firstDigit = s.search(/\d/);
  if (s.slice(0, firstDigit).includes("-") || /\d\s*-$/.test(s)) negative = true;

  // Keep the number itself; drop currency signs, codes, spaces and apostrophes used as separators.
  let n = s.slice(firstDigit).replace(/[^\d.,]+$/, "");
  if (/[^\d.,\s'\u00A0\u202F]/.test(n)) return null; // letters in the middle: not an amount
  n = n.replace(/[\s'\u00A0\u202F]/g, "");

  const dots = (n.match(/\./g) ?? []).length;
  const commas = (n.match(/,/g) ?? []).length;
  if (dots && commas) {
    const decimal = n.lastIndexOf(".") > n.lastIndexOf(",") ? "." : ",";
    n = n.replace(decimal === "." ? /,/g : /\./g, "").replace(",", ".");
  } else if (commas) {
    n = commas === 1 && /,\d{1,2}$/.test(n) ? n.replace(",", ".") : n.replace(/,/g, "");
  } else if (dots > 1) {
    n = n.replace(/\./g, "");
  }

  const match = /^(\d+)(?:\.(\d*))?$/.exec(n);
  if (!match || match[1]!.length > 12) return null;
  const whole = Number(match[1]);
  const fraction = (match[2] ?? "").padEnd(3, "0");
  const cents = whole * 100 + Number(fraction.slice(0, 2)) + (Number(fraction[2]) >= 5 ? 1 : 0);
  return { cents, negative: negative && cents > 0 };
}
