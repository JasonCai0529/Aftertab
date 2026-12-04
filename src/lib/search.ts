// Searching bills. Pure, so unit-testable.
//
// Every word of the query has to match something on the bill. A plain word can match
// the title, a person, a tag or the category, and words like "march", "2026", "42" or
// ">50" also match dates and amounts. Narrower forms:
//   @sam            only people
//   #hawaii         only tags
//   $12.50  >50  <=20  10-20   only amounts (exact amounts check the total and your share;
//                                comparisons and ranges check the total)
//   "friday dinner" a phrase, words in that order
// Case, accents and apostrophes are ignored: "jose" finds "José", "lulas" finds "Lula's".
// Words match from their start ("din" finds "dinner"); from 3 letters on they can also
// match inside a word ("burger" finds "cheeseburger").

import { categoryById } from "../config";
import { formatCents } from "./money";
import { shareOf } from "./bills";
import type { Bill } from "./types";

export type HitKind = "title" | "person" | "tag" | "category" | "amount" | "date";

/** One reason a bill matched, worded for showing next to it. */
export interface Hit {
  kind: HitKind;
  text: string;
}

export interface BillMatch {
  hits: Hit[];
  /** The text terms that matched words of the title, for highlighting them. */
  titleTerms: string[];
  /** Tags that matched, as written on the bill. */
  tags: string[];
}

type Term =
  | {
      kind: "text";
      text: string;
      only?: "person" | "tag";
      amount?: CentsRange;
      year?: string;
      month?: number;
    }
  | { kind: "amount"; range: CentsRange; totalOnly: boolean }
  | { kind: "date"; prefix: string };

interface CentsRange {
  min: number;
  max: number;
}

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

/** "march", "mar" and "sept" are months; "marc" isn't. */
function monthOf(word: string): number | null {
  if (word === "sept") return 9;
  const i = MONTHS.findIndex((m) => m === word || (word.length === 3 && m.startsWith(word)));
  return i < 0 ? null : i + 1;
}

/** Lowercase, without accents or apostrophes, punctuation turned into single spaces. */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function wordsOf(text: string): string[] {
  const n = normalize(text);
  return n ? n.split(" ") : [];
}

/** Whether a normalized term (a word, or a phrase with spaces) matches the text. */
function textMatches(term: string, text: string): boolean {
  if (term.includes(" ")) return ` ${normalize(text)} `.includes(` ${term}`);
  return wordsOf(text).some((w) => w.startsWith(term) || (term.length >= 3 && w.includes(term)));
}

const NUMBER = String.raw`\$?(\d+)(?:\.(\d{1,2}))?`;

function toCents(whole: string, fraction: string | undefined): number {
  return Number(whole) * 100 + Number((fraction ?? "").padEnd(2, "0"));
}

/** "12" is anything from $12.00 to $12.99; "12.5" is exactly $12.50. */
function amountRange(whole: string, fraction: string | undefined): CentsRange {
  const cents = toCents(whole, fraction);
  return { min: cents, max: fraction === undefined ? cents + 99 : cents };
}

/** Splits the query into words, keeping "quoted phrases" together. */
function tokens(query: string): string[] {
  const spaced = query.replace(/[“”]/g, '"').replace(/([<>]=?)\s+(?=\$?\d)/g, "$1"); // "> 50" is ">50"
  return [...spaced.matchAll(/"([^"]*)"?|(\S+)/g)].map((m) => (m[1] !== undefined ? `"${m[1]}` : m[2]!));
}

function parseToken(raw: string): Term | null {
  if (raw.startsWith('"')) {
    const text = normalize(raw.slice(1));
    return text ? { kind: "text", text } : null;
  }
  const plain = raw.toLowerCase().replace(/,/g, "");

  // Before ranges, so "2026-03" is March 2026 and not $20.26 to $0.03.
  if (/^\d{4}-\d{2}(-\d{2})?$/.test(plain)) return { kind: "date", prefix: plain };

  const compare = plain.match(new RegExp(`^(>=|<=|>|<)${NUMBER}$`));
  if (compare) {
    const cents = toCents(compare[2]!, compare[3]);
    const range = {
      ">": { min: cents + 1, max: Infinity },
      ">=": { min: cents, max: Infinity },
      "<": { min: 0, max: cents - 1 },
      "<=": { min: 0, max: cents },
    }[compare[1]!]!;
    return { kind: "amount", range, totalOnly: true };
  }

  const between = plain.match(new RegExp(`^${NUMBER}-${NUMBER}$`));
  if (between) {
    const a = toCents(between[1]!, between[2]);
    const b = toCents(between[3]!, between[4]);
    return {
      kind: "amount",
      range: { min: Math.min(a, b), max: Math.max(a, b) },
      totalOnly: true,
    };
  }

  const amount = plain.match(new RegExp(`^${NUMBER}$`));
  if (amount) {
    const range = amountRange(amount[1]!, amount[2]);
    if (plain.startsWith("$")) return { kind: "amount", range, totalOnly: false };
    // A bare number could also be part of a title ("Room 12") or a year.
    const year = /^(19|20)\d\d$/.test(plain) ? plain : undefined;
    return { kind: "text", text: plain, amount: range, year };
  }

  if (plain.startsWith("@") || plain.startsWith("#")) {
    const text = normalize(plain.slice(1));
    return text ? { kind: "text", text, only: plain.startsWith("@") ? "person" : "tag" } : null;
  }

  const text = normalize(plain);
  if (!text) return null;
  const month = monthOf(text);
  return month === null ? { kind: "text", text } : { kind: "text", text, month };
}

export function parseSearch(query: string): Term[] {
  return tokens(query)
    .map(parseToken)
    .filter((t): t is Term => t !== null);
}

const inRange = (cents: number, r: CentsRange) => cents >= r.min && cents <= r.max;

function monthLabel(iso: string) {
  const [y, m] = iso.split("-");
  const name = MONTHS[Number(m) - 1] ?? "";
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${y}`;
}

/** The reasons one term matches the bill; empty if it doesn't. */
function termHits(term: Term, bill: Bill, uid: string, titleTerms: string[]): Hit[] {
  const hits: Hit[] = [];
  const total = {
    kind: "amount",
    text: `${formatCents(bill.totalCents)} total`,
  } as const;
  const mine = shareOf(bill, uid);

  if (term.kind === "amount") {
    if (inRange(bill.totalCents, term.range)) hits.push(total);
    else if (!term.totalOnly && mine > 0 && inRange(mine, term.range))
      hits.push({ kind: "amount", text: `your share ${formatCents(mine)}` });
    return hits;
  }

  if (term.kind === "date") {
    if (bill.date.startsWith(term.prefix)) hits.push({ kind: "date", text: monthLabel(bill.date) });
    return hits;
  }

  if (!term.only) {
    if (textMatches(term.text, bill.title)) {
      hits.push({ kind: "title", text: bill.title });
      titleTerms.push(term.text);
    }
    const category = categoryById(bill.category).label;
    if (textMatches(term.text, category)) hits.push({ kind: "category", text: category });
  }
  if (term.only !== "person") {
    for (const tag of bill.tags ?? []) if (textMatches(term.text, tag)) hits.push({ kind: "tag", text: tag });
  }
  if (term.only !== "tag") {
    const compact = term.text.replace(/ /g, "");
    for (const s of Object.values(bill.shares)) {
      if (textMatches(term.text, s.name) || normalize(s.username).replace(/ /g, "").startsWith(compact))
        hits.push({ kind: "person", text: s.name });
    }
  }
  if (term.only) return hits;

  if (term.amount) {
    if (inRange(bill.totalCents, term.amount)) hits.push(total);
    else if (mine > 0 && inRange(mine, term.amount))
      hits.push({ kind: "amount", text: `your share ${formatCents(mine)}` });
  }
  if (term.year && bill.date.startsWith(term.year)) hits.push({ kind: "date", text: term.year });
  if (term.month !== undefined && Number(bill.date.slice(5, 7)) === term.month)
    hits.push({ kind: "date", text: monthLabel(bill.date) });
  return hits;
}

/** How the bill matches the search, or null if it doesn't. */
export function matchBill(bill: Bill, terms: Term[], uid: string): BillMatch | null {
  const titleTerms: string[] = [];
  const seen = new Set<string>();
  const hits: Hit[] = [];
  for (const term of terms) {
    const found = termHits(term, bill, uid, titleTerms);
    if (!found.length) return null;
    for (const hit of found) {
      const key = `${hit.kind}:${hit.text}`;
      if (!seen.has(key)) {
        seen.add(key);
        hits.push(hit);
      }
    }
  }
  return {
    hits,
    titleTerms,
    tags: hits.filter((h) => h.kind === "tag").map((h) => h.text),
  };
}

/** The bills matching the query, in the order given, with why each one matched. */
export function searchBills<T extends Bill>(
  bills: T[],
  query: string,
  uid: string
): { bills: T[]; matches: Map<string, BillMatch> } {
  const terms = parseSearch(query);
  const matches = new Map<string, BillMatch>();
  if (!terms.length) return { bills, matches };
  const found = bills.filter((b) => {
    const m = matchBill(b, terms, uid);
    if (m) matches.set(b.id, m);
    return m !== null;
  });
  return { bills: found, matches };
}

export function matchesSearch(bill: Bill, query: string, uid = ""): boolean {
  const terms = parseSearch(query);
  return !terms.length || matchBill(bill, terms, uid) !== null;
}

/**
 * Splits text into parts, marking the words that a search term matched, for <mark>.
 * Uses the same word matching as the search, so what's marked is what matched.
 */
export function highlight(text: string, terms: string[]): { text: string; hit: boolean }[] {
  const single = terms.filter((t) => !t.includes(" "));
  const phraseWords = new Set(terms.filter((t) => t.includes(" ")).flatMap((t) => t.split(" ")));
  if (!single.length && !phraseWords.size) return [{ text, hit: false }];
  const parts: { text: string; hit: boolean }[] = [];
  let last = 0;
  for (const m of text.matchAll(/[\p{L}\p{N}\p{M}'’]+/gu)) {
    const word = normalize(m[0]);
    const hit =
      phraseWords.has(word) ||
      single.some((t) => word.startsWith(t) || (t.length >= 3 && word.replace(/ /g, "").includes(t)));
    if (!hit) continue;
    if (m.index > last) parts.push({ text: text.slice(last, m.index), hit: false });
    parts.push({ text: m[0], hit: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), hit: false });
  return parts;
}
