import { describe, expect, test } from "vitest";
import { addTag, cleanTag, hasTag, tagGroups, tagHref, tagKey, tagSuggestions } from "../../src/lib/tags";
import { matchesSearch } from "../../src/lib/search";
import { bill } from "./fixtures";

describe("cleaning tags", () => {
  test("trims, collapses spaces and drops a leading #", () => {
    expect(cleanTag("  Hawaii    trip ")).toBe("Hawaii trip");
    expect(cleanTag("#Chicago day tour")).toBe("Chicago day tour");
    expect(cleanTag("## spaced")).toBe("spaced");
  });

  test("tags match without regard to case", () => {
    expect(tagKey("Hawaii Trip")).toBe(tagKey(" hawaii  trip"));
    expect(hasTag(bill({ tags: ["Hawaii trip"] }), "hawaii trip")).toBe(true);
    expect(hasTag(bill({ tags: [] }), "hawaii trip")).toBe(false);
  });

  test("tag page links use the lowercase form", () => {
    expect(tagHref("Hawaii Trip")).toBe("/tags/hawaii%20trip");
  });
});

describe("adding a tag", () => {
  test("adds a cleaned tag", () => {
    expect(addTag([], " Hawaii trip ")).toEqual({ tags: ["Hawaii trip"], problem: null });
  });

  test("ignores blanks and duplicates in any case", () => {
    const tags = ["Hawaii trip"];
    expect(addTag(tags, "   ").tags).toBe(tags);
    expect(addTag(tags, "HAWAII TRIP")).toEqual({ tags, problem: null });
  });

  test("limits length and count", () => {
    expect(addTag([], "x".repeat(31)).problem).toMatch(/30 characters/);
    expect(addTag([], "x".repeat(30)).problem).toBeNull();
    expect(addTag(["a", "b", "c", "d", "e"], "f").problem).toMatch(/up to 5 tags/);
  });
});

describe("grouping bills by tag", () => {
  const bills = [
    bill({ id: "flight", date: "2026-06-01", totalCents: 90000, tags: ["hawaii trip"] }),
    bill({ id: "luau", date: "2026-06-04", totalCents: 30000, tags: ["Hawaii Trip", "Food"] }),
    bill({ id: "pizza", date: "2026-05-01", totalCents: 3000, tags: [] }),
    bill({ id: "deepdish", date: "2026-04-10", totalCents: 6000, tags: ["Chicago"] }),
  ];

  test("groups case-insensitively, newest tag first, named as first written", () => {
    const groups = tagGroups(bills);
    expect(groups.map((g) => g.label)).toEqual(["hawaii trip", "Food", "Chicago"]);
    const hawaii = groups[0]!;
    expect(hawaii.bills.map((b) => b.id)).toEqual(["luau", "flight"]);
    expect(hawaii.totalCents).toBe(120000);
    expect([hawaii.from, hawaii.to]).toEqual(["2026-06-01", "2026-06-04"]);
  });

  test("a bill listing the same tag twice is only counted once", () => {
    const [group] = tagGroups([bill({ tags: ["Trip", "trip"] })]);
    expect(group!.bills).toHaveLength(1);
    expect(group!.totalCents).toBe(3000);
  });

  test("suggestions are the tags in use", () => {
    expect(tagSuggestions(bills)).toEqual(["hawaii trip", "Food", "Chicago"]);
  });

  test("bills without a tags field are treated as untagged", () => {
    const old = bill();
    delete (old as Partial<typeof old>).tags;
    expect(tagGroups([old])).toEqual([]);
    expect(matchesSearch(old, "dinner")).toBe(true);
  });

  test("search finds bills by tag", () => {
    expect(matchesSearch(bills[1]!, "hawaii")).toBe(true);
    expect(matchesSearch(bills[1]!, "#food")).toBe(true);
    expect(matchesSearch(bills[2]!, "hawaii")).toBe(false);
  });
});
