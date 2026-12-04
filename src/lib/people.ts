// Sorting and filtering lists of people, e.g. friends. Pure, so unit-testable.

import type { Person } from "./types";

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** Alphabetical by name, then by username. */
export function sortByName<T extends Pick<Person, "displayName" | "username">>(people: T[]): T[] {
  return [...people].sort(
    (a, b) => collator.compare(a.displayName, b.displayName) || collator.compare(a.username, b.username)
  );
}

/**
 * People whose name or username matches what was typed: each word must start a word in
 * their name, or start their username. "ma" finds "Maya Ruiz", "mr" doesn't; "@ma" and
 * "ru" do too.
 */
export function filterPeople<T extends Pick<Person, "displayName" | "username">>(people: T[], query: string): T[] {
  const words = query.toLowerCase().replace(/@/g, " ").split(/\s+/).filter(Boolean);
  if (!words.length) return people;
  return people.filter((p) => {
    const parts = [...p.displayName.toLowerCase().split(/\s+/), p.username.toLowerCase()];
    return words.every((w) => parts.some((part) => part.startsWith(w)));
  });
}
