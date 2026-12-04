import { describe, expect, test } from "vitest";
import { highlight, matchBill, matchesSearch, normalize, parseSearch, searchBills } from "../../src/lib/search";
import { bill } from "./fixtures";

// $30 dinner on Mar 14 2026, split $10 each between Maya, Theo and Sam.
const b = bill({ title: "Friday dinner at Lula's", tags: ["Chicago trip"] });
const why = (query: string, uid = "theo") => matchBill(b, parseSearch(query), uid)?.hits.map((h) => h.text);

describe("search: words", () => {
  test("matches title, people, username, category and tags, ignoring case", () => {
    expect(matchesSearch(b, "")).toBe(true);
    expect(matchesSearch(b, "   ")).toBe(true);
    expect(matchesSearch(b, "lula")).toBe(true);
    expect(matchesSearch(b, "THEO")).toBe(true);
    expect(matchesSearch(b, "@sam")).toBe(true);
    expect(matchesSearch(b, "food")).toBe(true); // Food & drink
    expect(matchesSearch(b, "chicago")).toBe(true);
  });

  test("every word has to match, each anywhere on the bill", () => {
    expect(matchesSearch(b, "dinner theo")).toBe(true);
    expect(matchesSearch(b, "chicago sam food")).toBe(true);
    expect(matchesSearch(b, "dinner priya")).toBe(false);
  });

  test("words match from their start, and inside a word from 3 letters on", () => {
    expect(matchesSearch(b, "din")).toBe(true);
    expect(matchesSearch(b, "nner")).toBe(true);
    expect(matchesSearch(b, "am")).toBe(false); // no longer finds every "Sam"-like name by accident…
    expect(matchesSearch(b, "sa")).toBe(true); // …but the start of a name still works
    const burger = bill({ title: "Cheeseburgers" });
    expect(matchesSearch(burger, "burger")).toBe(true);
  });

  test("accents, apostrophes and punctuation don't matter", () => {
    expect(normalize("  José's Café-Bar! ")).toBe("joses cafe bar");
    const cafe = bill({ title: "Café Olé" });
    expect(matchesSearch(cafe, "cafe ole")).toBe(true);
    expect(matchesSearch(cafe, "CAFÉ")).toBe(true);
    expect(matchesSearch(b, "lulas")).toBe(true);
    expect(matchesSearch(b, "lula's")).toBe(true);
  });

  test("@ only searches people and # only searches tags", () => {
    expect(matchesSearch(b, "@friday")).toBe(false);
    expect(matchesSearch(b, "#theo")).toBe(false);
    expect(matchesSearch(b, "#trip")).toBe(true);
    expect(matchesSearch(b, "@")).toBe(true); // nothing to search for yet
  });

  test("quotes keep a phrase together", () => {
    expect(matchesSearch(b, '"friday dinner"')).toBe(true);
    expect(matchesSearch(b, '"dinner friday"')).toBe(false);
    expect(matchesSearch(b, "dinner friday")).toBe(true);
    expect(matchesSearch(b, '"chicago tr')).toBe(true); // an unfinished quote, while typing
  });
});

describe("search: amounts", () => {
  test("a number finds the total or your share, to the dollar", () => {
    expect(why("30")).toEqual(["$30.00 total"]);
    expect(why("$30")).toEqual(["$30.00 total"]);
    expect(why("10")).toEqual(["your share $10.00"]);
    expect(why("10", "priya")).toBeUndefined(); // not on the bill, so no share
    expect(matchesSearch(bill({ totalCents: 3049 }), "30")).toBe(true);
    expect(matchesSearch(bill({ totalCents: 3100 }), "30")).toBe(false);
  });

  test("cents make it exact, and commas are fine", () => {
    expect(matchesSearch(bill({ totalCents: 3050 }), "30.50")).toBe(true);
    expect(matchesSearch(bill({ totalCents: 3050 }), "30.5")).toBe(true);
    expect(matchesSearch(bill({ totalCents: 3049 }), "30.50")).toBe(false);
    expect(matchesSearch(bill({ totalCents: 123456 }), "$1,234.56")).toBe(true);
  });

  test("comparisons and ranges check the total", () => {
    expect(matchesSearch(b, ">20")).toBe(true);
    expect(matchesSearch(b, "> 20")).toBe(true);
    expect(matchesSearch(b, ">30")).toBe(false);
    expect(matchesSearch(b, ">=30")).toBe(true);
    expect(matchesSearch(b, "<30")).toBe(false);
    expect(matchesSearch(b, "<=$30")).toBe(true);
    expect(matchesSearch(b, "20-40")).toBe(true);
    expect(matchesSearch(b, "$40-$20")).toBe(true);
    expect(matchesSearch(b, "31-40")).toBe(false);
    expect(why(">20")).toEqual(["$30.00 total"]);
  });

  test("a bare number can also be part of the title", () => {
    expect(matchesSearch(bill({ title: "Room 412 deposit" }), "412")).toBe(true);
    expect(matchesSearch(bill({ title: "Room 412 deposit" }), "$412")).toBe(false);
  });
});

describe("search: dates", () => {
  test("months, years and ISO dates", () => {
    expect(why("march")).toEqual(["March 2026"]);
    expect(matchesSearch(b, "mar")).toBe(true);
    expect(matchesSearch(b, "april")).toBe(false);
    expect(matchesSearch(b, "2026")).toBe(true);
    expect(matchesSearch(b, "2025")).toBe(false);
    expect(matchesSearch(b, "2026-03")).toBe(true);
    expect(matchesSearch(b, "2026-03-14")).toBe(true);
    expect(matchesSearch(b, "2026-03-15")).toBe(false);
    expect(matchesSearch(bill({ date: "2026-09-02" }), "sept")).toBe(true);
  });

  test("combine with other words", () => {
    expect(matchesSearch(b, "dinner march")).toBe(true);
    expect(matchesSearch(b, "dinner june")).toBe(false);
  });
});

describe("search: results", () => {
  test("lists why each bill matched, once each", () => {
    expect(why("theo")).toEqual(["Theo"]);
    expect(why("chicago")).toEqual(["Chicago trip"]);
    expect(why("food friday")).toEqual(["Food & drink", "Friday dinner at Lula's"]);
    const m = matchBill(b, parseSearch("dinner dinner #chicago"), "theo")!;
    expect(m.titleTerms).toEqual(["dinner", "dinner"]);
    expect(m.hits).toHaveLength(2);
    expect(m.tags).toEqual(["Chicago trip"]);
  });

  test("searchBills keeps the order and reports matches", () => {
    const bills = [
      bill({ id: "1", title: "Taxi" }),
      bill({ id: "2", title: "Lunch" }),
      bill({ id: "3", title: "Taxi home" }),
    ];
    const r = searchBills(bills, "taxi", "maya");
    expect(r.bills.map((x) => x.id)).toEqual(["1", "3"]);
    expect([...r.matches.keys()]).toEqual(["1", "3"]);
    expect(searchBills(bills, "", "maya").bills).toBe(bills);
  });

  test("highlight marks the words that matched", () => {
    expect(highlight("Friday dinner at Lula's", ["din", "lula"])).toEqual([
      { text: "Friday ", hit: false },
      { text: "dinner", hit: true },
      { text: " at ", hit: false },
      { text: "Lula's", hit: true },
    ]);
    expect(highlight("Café", ["cafe"])).toEqual([{ text: "Café", hit: true }]);
    expect(highlight("Taxi", [])).toEqual([{ text: "Taxi", hit: false }]);
  });
});
