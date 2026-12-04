import { describe, expect, test } from "vitest";
import { filterPeople, sortByName } from "../../src/lib/people";

const p = (displayName: string, username: string) => ({ uid: username, displayName, username });
const friends = [p("theo Park", "theo"), p("Maya Ruiz", "maya"), p("Álvaro", "alvaro"), p("Maya Chen", "mayac")];

describe("sorting friends", () => {
  test("alphabetical, ignoring case and accents, then by username", () => {
    expect(sortByName(friends).map((f) => f.username)).toEqual(["alvaro", "mayac", "maya", "theo"]);
  });

  test("doesn't change the list it was given", () => {
    const copy = [...friends];
    sortByName(friends);
    expect(friends).toEqual(copy);
  });
});

describe("filtering friends", () => {
  const names = (q: string) => filterPeople(friends, q).map((f) => f.username);

  test("an empty query keeps everyone", () => {
    expect(names("  ")).toHaveLength(4);
  });

  test("matches the start of any word in the name, or the username", () => {
    expect(names("ma")).toEqual(["maya", "mayac"]);
    expect(names("ruiz")).toEqual(["maya"]);
    expect(names("@mayac")).toEqual(["mayac"]);
    expect(names("MAYA ch")).toEqual(["mayac"]);
  });

  test("doesn't match the middle of words", () => {
    expect(names("aya")).toEqual([]);
  });
});
