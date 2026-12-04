// Tags group bills, like "Hawaii trip" or "Chicago day tour". Pure, so unit-testable.
//
// A tag is stored as typed (tidied up), but tags match without regard to case, so
// "Hawaii trip" and "hawaii Trip" are the same group.

import { MAX_TAG_LENGTH, MAX_TAGS } from "../config";
import { sortBills } from "./bills";
import type { Bill } from "./types";

/** Trims and collapses spaces, and drops a leading "#". */
export function cleanTag(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().replace(/^#+\s*/, "");
}

/** What tags are compared by. Also used in tag page URLs. */
export function tagKey(tag: string): string {
  return cleanTag(tag).toLowerCase();
}

export function tagsOf(bill: Pick<Bill, "tags">): string[] {
  return Array.isArray(bill.tags) ? bill.tags : [];
}

export function hasTag(bill: Pick<Bill, "tags">, key: string): boolean {
  return tagsOf(bill).some((t) => tagKey(t) === key);
}

/** Adds a typed tag to a list, or explains why it can't be added. */
export function addTag(tags: string[], raw: string): { tags: string[]; problem: string | null } {
  const tag = cleanTag(raw);
  if (!tag) return { tags, problem: null };
  if (tag.length > MAX_TAG_LENGTH) return { tags, problem: `Keep tags to ${MAX_TAG_LENGTH} characters.` };
  if (tags.some((t) => tagKey(t) === tagKey(tag))) return { tags, problem: null };
  if (tags.length >= MAX_TAGS) return { tags, problem: `A bill can have up to ${MAX_TAGS} tags.` };
  return { tags: [...tags, tag], problem: null };
}

export interface TagGroup {
  key: string;
  /** How the tag was first written, so the name doesn't change if someone types it differently later. */
  label: string;
  bills: Bill[];
  /** Everything spent on these bills, by everyone. */
  totalCents: number;
  /** Earliest and latest bill dates, YYYY-MM-DD. */
  from: string;
  to: string;
}

/** Every tag on these bills, most recently used first. */
export function tagGroups(bills: Bill[]): TagGroup[] {
  const groups = new Map<string, TagGroup>();
  for (const bill of sortBills(bills)) {
    for (const tag of tagsOf(bill)) {
      const key = tagKey(tag);
      let group = groups.get(key);
      if (!group) {
        group = { key, label: tag, bills: [], totalCents: 0, from: bill.date, to: bill.date };
        groups.set(key, group);
      }
      if (group.bills.includes(bill)) continue;
      group.label = tag; // bills come newest first, so this ends on the first spelling
      group.bills.push(bill);
      group.totalCents += bill.totalCents;
      if (bill.date < group.from) group.from = bill.date;
    }
  }
  return [...groups.values()];
}

/** Tag names to suggest while typing: most recently used first. */
export function tagSuggestions(bills: Bill[]): string[] {
  return tagGroups(bills).map((g) => g.label);
}

export function tagHref(tag: string): string {
  return `/tags/${encodeURIComponent(tagKey(tag))}`;
}
