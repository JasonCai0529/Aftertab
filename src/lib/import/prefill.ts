// A bill started from a link: /new?title=Blue%20Bottle&amount=18.40&date=2026-03-14&category=food
// The iPhone Shortcuts automation for Apple Pay opens one of these right after a payment.

import { CATEGORIES, MAX_TITLE_LENGTH, MAX_TOTAL_CENTS, type CategoryId } from "../../config";
import { parseAmount } from "./amount";
import { parseDate } from "./dates";
import { guessCategory } from "./merchant";

export interface Prefill {
  title: string;
  totalCents: number | null;
  date: string | null;
  category: CategoryId | null;
  /** Where the link came from: the Apple Pay automation, or anything else. */
  source: "applepay" | "link";
}

const KEYS = new Set(["title", "amount", "date", "category", "from", "with", "tag", "draft"]);

function decode(text: string): string {
  const spaced = text.replace(/\+/g, " ");
  try {
    return decodeURIComponent(spaced);
  } catch {
    // A stray "%" (say, "50% off"): decode what can be decoded.
    return spaced.replace(/%[0-9A-Fa-f]{2}/g, (seq) => {
      try {
        return decodeURIComponent(seq);
      } catch {
        return seq;
      }
    });
  }
}

/**
 * Reads the query string. Shortcuts doesn't always encode the merchant's name, so a title
 * like "Barnes & Noble" can arrive split at the "&": pieces that aren't one of our own
 * parameters are joined back onto the title. Returns null when the link fills nothing in.
 */
export function readPrefill(search: string, today: string): Prefill | null {
  const values: Record<string, string> = {};
  let last = "";
  for (const piece of search.replace(/^\?/, "").split("&")) {
    const eq = piece.indexOf("=");
    const key = eq > 0 ? decode(piece.slice(0, eq)).toLowerCase() : "";
    if (KEYS.has(key)) {
      last = key;
      values[key] = decode(piece.slice(eq + 1));
    } else if (last === "title") {
      values.title += `&${decode(piece)}`;
    }
  }

  const title = (values.title ?? "").replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim().slice(0, MAX_TITLE_LENGTH).trim();
  const amount = parseAmount(values.amount ?? "");
  const totalCents = amount && amount.cents > 0 && amount.cents <= MAX_TOTAL_CENTS ? amount.cents : null;
  const parsedDate = parseDate(values.date ?? "");
  const date = parsedDate && parsedDate <= today ? parsedDate : null;
  const named = CATEGORIES.find((c) => c.id === values.category?.toLowerCase().trim())?.id ?? null;
  const guessed = title ? guessCategory(title) : null;
  const category = named ?? (guessed === "other" ? null : guessed);

  if (!title && totalCents === null && !date && !named) return null;
  return { title, totalCents, date, category, source: values.from?.toLowerCase() === "applepay" ? "applepay" : "link" };
}
