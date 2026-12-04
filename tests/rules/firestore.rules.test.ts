// Runs firestore.rules in the Firestore emulator: `npm run test:rules`.

import { readFileSync } from "node:fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  collection,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-aftertab-rules",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 },
  });
});
afterAll(() => env.cleanup());
beforeEach(() => env.clearFirestore());

const as = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore;
const anon = () => env.unauthenticatedContext().firestore() as unknown as Firestore;

function newBill(overrides: Record<string, unknown> = {}) {
  return {
    title: "Dinner",
    category: "food",
    date: "2026-03-14",
    totalCents: 3000,
    createdBy: "maya",
    createdByName: "Maya",
    participantIds: ["maya", "theo", "sam"],
    shares: {
      maya: { name: "Maya", username: "maya", amountCents: 1000 },
      theo: { name: "Theo", username: "theo", amountCents: 1000 },
      sam: { name: "Sam", username: "sam", amountCents: 1000 },
    },
    paid: { maya: serverTimestamp() },
    createdAt: serverTimestamp(),
    ...overrides,
  };
}

/** Writes someone's friends list directly, bypassing the rules. */
async function seedFriends(uid: string, friendIds: string[]) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore() as unknown as Firestore, "friends", uid), {
      ids: Object.fromEntries(friendIds.map((id) => [id, { username: id, name: id, addedAt: new Date() }])),
    });
  });
}

/** Writes a bill directly, bypassing the rules, as if Maya had added it. */
async function seedBill(id = "dinner", paid: Record<string, unknown> = { maya: new Date() }) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore() as unknown as Firestore, "bills", id), {
      ...newBill(),
      paid,
      createdAt: new Date(),
    });
  });
}

describe("profiles and usernames", () => {
  async function signUp(db: Firestore, uid: string, username: string) {
    const batch = writeBatch(db);
    batch.set(doc(db, "usernames", username), { uid });
    batch.set(doc(db, "users", uid), { username, displayName: "Maya", createdAt: serverTimestamp() });
    return batch.commit();
  }

  test("you can claim a free username for yourself", async () => {
    await assertSucceeds(signUp(as("maya"), "maya", "maya"));
  });

  test("a taken username can't be claimed again", async () => {
    await signUp(as("maya"), "maya", "maya");
    await assertFails(signUp(as("mallory"), "mallory", "maya"));
  });

  test("usernames must be lowercase letters, numbers and underscores", async () => {
    await assertFails(signUp(as("maya"), "maya", "Maya!"));
  });

  test("you can rename yourself but not change your username", async () => {
    await signUp(as("maya"), "maya", "maya");
    await assertSucceeds(updateDoc(doc(as("maya"), "users", "maya"), { displayName: "Maya R." }));
    await assertFails(updateDoc(doc(as("maya"), "users", "maya"), { username: "queen" }));
    await assertFails(updateDoc(doc(as("maya"), "users", "maya"), { displayName: "" }));
    await assertFails(updateDoc(doc(as("theo"), "users", "maya"), { displayName: "Hacked" }));
  });

  test("profiles are only visible when signed in", async () => {
    await signUp(as("maya"), "maya", "maya");
    await assertSucceeds(getDoc(doc(as("theo"), "users", "maya")));
    await assertFails(getDoc(doc(anon(), "users", "maya")));
  });
});

describe("friends", () => {
  const entry = (id: string) => ({ username: id, name: id, addedAt: serverTimestamp() });
  const reqId = (from: string, to: string) => `${from}_${to}`;

  /** Profiles, so requests can be sent between these people. */
  async function seedUsers(...uids: string[]) {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore;
      for (const uid of uids)
        await setDoc(doc(db, "users", uid), { username: uid, displayName: uid, createdAt: new Date() });
    });
  }

  const request = (db: Firestore, from: string, to: string, overrides: Record<string, unknown> = {}) =>
    setDoc(doc(db, "friendRequests", reqId(from, to)), {
      from,
      to,
      fromName: from,
      fromUsername: from,
      toName: to,
      toUsername: to,
      createdAt: serverTimestamp(),
      ...overrides,
    });

  /** What the app does when `me` accepts `from`'s request. */
  function accept(db: Firestore, me: string, from: string) {
    const batch = writeBatch(db);
    batch.set(doc(db, "friends", me), { ids: { [from]: entry(from) }, acceptedFrom: from }, { merge: true });
    batch.set(doc(db, "friends", from), { ids: { [me]: entry(me) } }, { merge: true });
    batch.delete(doc(db, "friendRequests", reqId(from, me)));
    return batch.commit();
  }

  /** What the app does when `me` removes `friend`: off both lists. */
  function unfriend(db: Firestore, me: string, friend: string) {
    const batch = writeBatch(db);
    batch.update(doc(db, "friends", me), { [`ids.${friend}`]: deleteField() });
    batch.set(doc(db, "friends", friend), { ids: { [me]: deleteField() } }, { merge: true });
    return batch.commit();
  }

  /** Who's on someone's list, read bypassing the rules. */
  async function ids(uid: string) {
    let found: string[] = [];
    await env.withSecurityRulesDisabled(async (ctx) => {
      const snap = await getDoc(doc(ctx.firestore() as unknown as Firestore, "friends", uid));
      found = Object.keys(snap.data()?.ids ?? {}).sort();
    });
    return found;
  }

  beforeEach(() => seedUsers("maya", "theo", "sam"));

  test("a request, once accepted, puts each person on the other's list", async () => {
    await assertSucceeds(request(as("maya"), "maya", "theo"));
    await assertSucceeds(accept(as("theo"), "theo", "maya"));
    expect(await ids("maya")).toEqual(["theo"]);
    expect(await ids("theo")).toEqual(["maya"]);
    // The request is gone, and can't be accepted twice.
    await assertFails(getDoc(doc(as("theo"), "friendRequests", reqId("maya", "theo"))));
  });

  test("accepting works when both of you already have friends", async () => {
    await seedFriends("maya", ["sam"]);
    await seedFriends("theo", ["sam"]);
    await request(as("maya"), "maya", "theo");
    await assertSucceeds(accept(as("theo"), "theo", "maya"));
    expect(await ids("maya")).toEqual(["sam", "theo"]);
    expect(await ids("theo")).toEqual(["maya", "sam"]);
  });

  test("nobody gets on a list without a request from its owner", async () => {
    // Adding someone to your own list without their request.
    await assertFails(setDoc(doc(as("maya"), "friends", "maya"), { ids: { theo: entry("theo") } }));
    await assertFails(
      setDoc(doc(as("maya"), "friends", "maya"), { ids: { theo: entry("theo") }, acceptedFrom: "theo" })
    );
    // Adding yourself to someone else's list.
    await assertFails(setDoc(doc(as("maya"), "friends", "theo"), { ids: { maya: entry("maya") } }, { merge: true }));
    // Accepting your own request.
    await request(as("maya"), "maya", "theo");
    await assertFails(accept(as("maya"), "maya", "theo"));
  });

  test("accepting adds exactly the person who asked", async () => {
    await request(as("maya"), "maya", "theo");
    // Sneaking someone else in alongside.
    await assertFails(
      setDoc(doc(as("theo"), "friends", "theo"), {
        ids: { maya: entry("maya"), sam: entry("sam") },
        acceptedFrom: "maya",
      })
    );
    await assertFails(setDoc(doc(as("theo"), "friends", "theo"), { ids: { sam: entry("sam") }, acceptedFrom: "maya" }));
    // Writing anything but yourself into the asker's list.
    await assertFails(setDoc(doc(as("theo"), "friends", "maya"), { ids: { sam: entry("sam") } }, { merge: true }));
    await assertFails(
      setDoc(
        doc(as("theo"), "friends", "maya"),
        { ids: { theo: entry("theo") }, acceptedFrom: "theo" },
        { merge: true }
      )
    );
  });

  test("you can't change someone else's list beyond your own entry", async () => {
    await seedFriends("maya", ["theo", "sam"]);
    await assertFails(updateDoc(doc(as("theo"), "friends", "maya"), { "ids.sam": deleteField() }));
    await assertFails(updateDoc(doc(as("theo"), "friends", "maya"), { "ids.theo.name": "Boss" }));
    await assertFails(deleteDoc(doc(as("theo"), "friends", "maya")));
  });

  test("removing a friend takes you off each other's lists", async () => {
    await request(as("maya"), "maya", "theo");
    await accept(as("theo"), "theo", "maya");
    await assertSucceeds(unfriend(as("maya"), "maya", "theo"));
    expect(await ids("maya")).toEqual([]);
    expect(await ids("theo")).toEqual([]);
    // Even if they had no list of their own (from before friendship went both ways).
    await seedFriends("sam", ["maya"]);
    await assertSucceeds(unfriend(as("sam"), "sam", "maya"));
    expect(await ids("sam")).toEqual([]);
  });

  test("your friends list is private", async () => {
    await seedFriends("maya", ["theo"]);
    await assertSucceeds(getDoc(doc(as("maya"), "friends", "maya")));
    await assertFails(getDoc(doc(as("theo"), "friends", "maya")));
    await assertFails(getDoc(doc(anon(), "friends", "maya")));
  });

  test("you can't befriend yourself or store anything else", async () => {
    await assertFails(setDoc(doc(as("maya"), "friends", "maya"), { ids: { maya: entry("maya") } }));
    await assertFails(setDoc(doc(as("maya"), "friends", "maya"), { ids: {}, extra: true }));
    await assertFails(setDoc(doc(as("maya"), "friends", "maya"), { ids: ["theo"] }));
    await assertFails(request(as("maya"), "maya", "maya"));
  });

  test("requests are sent as yourself, with your real name, to someone real", async () => {
    await assertSucceeds(request(as("maya"), "maya", "theo"));
    await assertFails(request(as("maya"), "theo", "sam")); // as someone else
    await assertFails(request(as("maya"), "maya", "sam", { fromName: "Theo" }));
    await assertFails(request(as("maya"), "maya", "sam", { fromUsername: "theo" }));
    await assertFails(request(as("maya"), "maya", "ghost"));
    await assertFails(request(as("maya"), "maya", "sam", { createdAt: new Date(0) }));
    await assertFails(request(as("maya"), "maya", "sam", { note: "hi" }));
    await assertFails(
      setDoc(doc(as("maya"), "friendRequests", "maya_theo2"), {
        from: "maya",
        to: "sam",
        fromName: "maya",
        fromUsername: "maya",
        toName: "sam",
        toUsername: "sam",
        createdAt: serverTimestamp(),
      })
    ); // the id has to match
    await assertFails(updateDoc(doc(as("maya"), "friendRequests", reqId("maya", "theo")), { toName: "x" }));
  });

  test("only the two people can see a request, and either can delete it", async () => {
    await request(as("maya"), "maya", "theo");
    await request(as("sam"), "sam", "theo");
    const theo = as("theo");
    await assertSucceeds(getDocs(query(collection(theo, "friendRequests"), where("to", "==", "theo"))));
    await assertSucceeds(getDocs(query(collection(as("maya"), "friendRequests"), where("from", "==", "maya"))));
    await assertFails(getDocs(query(collection(as("sam"), "friendRequests"), where("to", "==", "theo"))));
    await assertFails(getDoc(doc(as("sam"), "friendRequests", reqId("maya", "theo"))));
    await assertFails(deleteDoc(doc(as("sam"), "friendRequests", reqId("maya", "theo"))));
    await assertSucceeds(deleteDoc(doc(theo, "friendRequests", reqId("maya", "theo")))); // decline
    await assertSucceeds(deleteDoc(doc(as("sam"), "friendRequests", reqId("sam", "theo")))); // cancel
  });

  test("a declined or cancelled request can't be accepted", async () => {
    await request(as("maya"), "maya", "theo");
    await deleteDoc(doc(as("theo"), "friendRequests", reqId("maya", "theo")));
    await assertFails(accept(as("theo"), "theo", "maya"));
  });
});

describe("adding a bill", () => {
  // A new id each time, so every call is a create.
  const add = (db: Firestore, data: Record<string, unknown>) => setDoc(doc(collection(db, "bills")), data);
  beforeEach(() => seedFriends("maya", ["theo", "sam", "priya"]));

  test("a well-formed bill is accepted", async () => {
    await assertSucceeds(add(as("maya"), newBill()));
  });

  test("you can only add bills as yourself, listed first", async () => {
    await assertFails(add(as("theo"), newBill()));
    await assertFails(add(as("maya"), newBill({ participantIds: ["theo", "maya", "sam"] })));
  });

  test("shares must add up to the total", async () => {
    await assertFails(add(as("maya"), newBill({ totalCents: 3001 })));
  });

  test("every share must be a positive whole number of cents", async () => {
    const shares = (theo: unknown) => ({
      maya: { name: "Maya", username: "maya", amountCents: 2000 },
      theo: { name: "Theo", username: "theo", amountCents: theo },
      sam: { name: "Sam", username: "sam", amountCents: 1000 },
    });
    await assertFails(add(as("maya"), newBill({ shares: shares(0) })));
    await assertFails(add(as("maya"), newBill({ shares: shares(-10), totalCents: 2990 })));
    await assertFails(add(as("maya"), newBill({ shares: shares("1000") })));
  });

  test("everyone on the bill needs exactly one share", async () => {
    await assertFails(add(as("maya"), newBill({ participantIds: ["maya", "theo", "sam", "priya"] })));
    await assertFails(add(as("maya"), newBill({ participantIds: ["maya", "theo", "theo"] })));
  });

  test("you can't mark other people paid when adding a bill", async () => {
    await assertFails(add(as("maya"), newBill({ paid: { maya: serverTimestamp(), theo: serverTimestamp() } })));
  });

  test("you can only split a bill with people on your friends list", async () => {
    await seedFriends("maya", ["theo"]);
    await assertFails(add(as("maya"), newBill()));
    await seedFriends("maya", ["theo", "sam"]);
    await assertSucceeds(add(as("maya"), newBill()));
  });

  test("you need a friends list at all", async () => {
    await env.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore() as unknown as Firestore, "friends", "maya")));
    await assertFails(add(as("maya"), newBill()));
  });

  test("being on someone else's list doesn't let you add bills with them", async () => {
    await seedFriends("theo", []);
    const fromTheo = newBill({
      createdBy: "theo",
      createdByName: "Theo",
      participantIds: ["theo", "maya"],
      shares: {
        theo: { name: "Theo", username: "theo", amountCents: 1500 },
        maya: { name: "Maya", username: "maya", amountCents: 1500 },
      },
      paid: { theo: serverTimestamp() },
    });
    await assertFails(add(as("theo"), fromTheo));
    await seedFriends("theo", ["maya"]);
    await assertSucceeds(add(as("theo"), fromTheo));
  });

  test("tags are optional, up to 5 distinct ones of 1 to 30 characters", async () => {
    await assertSucceeds(add(as("maya"), newBill({ tags: [] })));
    await assertSucceeds(add(as("maya"), newBill({ tags: ["Hawaii trip", "a", "b", "c", "x".repeat(30)] })));
    await assertFails(add(as("maya"), newBill({ tags: ["a", "b", "c", "d", "e", "f"] })));
    await assertFails(add(as("maya"), newBill({ tags: ["x".repeat(31)] })));
    await assertFails(add(as("maya"), newBill({ tags: [""] })));
    await assertFails(add(as("maya"), newBill({ tags: ["trip", "trip"] })));
    await assertFails(add(as("maya"), newBill({ tags: [42] })));
    await assertFails(add(as("maya"), newBill({ tags: "trip" })));
  });

  test("the biggest possible bill fits within the rules' limits", async () => {
    // 20 people, 5 tags of the longest kind, and a full friends list (500).
    const others = Array.from({ length: 19 }, (_, i) => `friend${i}`);
    await seedFriends("maya", [...others, ...Array.from({ length: 481 }, (_, i) => `more${i}`)]);
    const ids = ["maya", ...others];
    const big = newBill({
      participantIds: ids,
      shares: Object.fromEntries(
        ids.map((id) => [id, { name: "N".repeat(40), username: "u".repeat(20), amountCents: 500_000 }])
      ),
      totalCents: 10_000_000,
      tags: ["x".repeat(30), "y".repeat(30), "z".repeat(30), "w".repeat(30), "v".repeat(30)],
    });
    await assertSucceeds(add(as("maya"), big));
  });

  test("bad details are rejected", async () => {
    await assertFails(add(as("maya"), newBill({ title: "" })));
    await assertFails(add(as("maya"), newBill({ category: "crypto" })));
    await assertFails(add(as("maya"), newBill({ date: "March 14" })));
    await assertFails(add(as("maya"), newBill({ extra: true })));
  });
});

describe("reading bills", () => {
  test("only people on a bill can see it", async () => {
    await seedBill();
    await assertSucceeds(getDoc(doc(as("theo"), "bills", "dinner")));
    await assertFails(getDoc(doc(as("priya"), "bills", "dinner")));
    await assertFails(getDoc(doc(anon(), "bills", "dinner")));
  });

  test("you can list your own bills but not everyone's", async () => {
    await seedBill();
    await assertSucceeds(getDocs(query(collection(as("theo"), "bills"), where("participantIds", "array-contains", "theo"))));
    await assertFails(getDocs(collection(as("theo"), "bills")));
  });
});

describe("payments", () => {
  const pay = (db: Firestore, who: string, at: unknown = serverTimestamp()) =>
    updateDoc(doc(db, "bills", "dinner"), { [`paid.${who}`]: at });
  const unpay = (db: Firestore, who: string) => updateDoc(doc(db, "bills", "dinner"), { [`paid.${who}`]: deleteField() });

  test("you can mark your own share paid", async () => {
    await seedBill();
    await assertSucceeds(pay(as("theo"), "theo"));
  });

  test("you can't mark someone else's share unless you added the bill", async () => {
    await seedBill();
    await assertFails(pay(as("theo"), "sam"));
    await assertSucceeds(pay(as("maya"), "sam"));
  });

  test("payment times come from the server", async () => {
    await seedBill();
    await assertFails(pay(as("theo"), "theo", new Date("2020-01-01")));
  });

  test("people who aren't on the bill can't pay into it", async () => {
    await seedBill();
    await assertFails(pay(as("priya"), "priya"));
    await assertFails(pay(as("maya"), "priya"));
  });

  test("you can undo your own payment; the creator can undo anyone's", async () => {
    await seedBill("dinner", { maya: new Date(), theo: new Date(), sam: new Date() });
    await assertSucceeds(unpay(as("theo"), "theo"));
    await assertFails(unpay(as("theo"), "sam"));
    await assertSucceeds(unpay(as("maya"), "sam"));
  });

  test("the creator's own share can't be undone", async () => {
    await seedBill();
    await assertFails(unpay(as("maya"), "maya"));
  });

  test("one change at a time", async () => {
    await seedBill();
    await assertFails(
      updateDoc(doc(as("maya"), "bills", "dinner"), { "paid.theo": serverTimestamp(), "paid.sam": serverTimestamp() })
    );
  });

  test("paying and undoing fit within the rules' limits on the biggest bill", async () => {
    const ids = ["maya", ...Array.from({ length: 19 }, (_, i) => `friend${i}`)];
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore() as unknown as Firestore, "bills", "dinner"), {
        ...newBill(),
        totalCents: 2000,
        participantIds: ids,
        shares: Object.fromEntries(ids.map((id) => [id, { name: id, username: id, amountCents: 100 }])),
        tags: ["x".repeat(30), "y".repeat(30), "z".repeat(30), "w".repeat(30), "v".repeat(30)],
        paid: { maya: new Date() },
        createdAt: new Date(),
      });
    });
    await assertSucceeds(pay(as("friend18"), "friend18"));
    await assertSucceeds(pay(as("maya"), "friend17"));
    await assertSucceeds(unpay(as("maya"), "friend18"));
    await assertSucceeds(
      updateDoc(doc(as("maya"), "bills", "dinner"), { title: "Big dinner", updatedAt: serverTimestamp() })
    );
  });

  test("settling up marks several bills in one batch", async () => {
    await seedBill("dinner");
    await seedBill("lunch");
    const db = as("theo");
    const batch = writeBatch(db);
    batch.update(doc(db, "bills", "dinner"), { "paid.theo": serverTimestamp() });
    batch.update(doc(db, "bills", "lunch"), { "paid.theo": serverTimestamp() });
    await assertSucceeds(batch.commit());
  });
});

describe("editing and deleting", () => {
  const edit = (db: Firestore, data: Record<string, unknown>) =>
    updateDoc(doc(db, "bills", "dinner"), { updatedAt: serverTimestamp(), ...data });

  test("the creator can change the title, category and date", async () => {
    await seedBill();
    await assertSucceeds(edit(as("maya"), { title: "Birthday dinner", category: "entertainment", date: "2026-03-13" }));
  });

  test("nobody else can edit details", async () => {
    await seedBill();
    await assertFails(edit(as("theo"), { title: "Free dinner" }));
    await assertFails(edit(as("theo"), { tags: ["Theo's trip"] }));
  });

  test("the creator can tag an older bill and change its tags", async () => {
    await seedBill(); // added before tags existed: no tags field
    await assertSucceeds(edit(as("maya"), { tags: ["Hawaii trip"] }));
    await assertSucceeds(edit(as("maya"), { tags: ["Hawaii trip", "Food"] }));
    await assertSucceeds(edit(as("maya"), { tags: [] }));
    await assertFails(edit(as("maya"), { tags: ["a", "b", "c", "d", "e", "f"] }));
  });

  test("removing a friend doesn't lock you out of bills you already share", async () => {
    await seedBill();
    await seedFriends("maya", []);
    await assertSucceeds(edit(as("maya"), { title: "Still mine" }));
    await assertSucceeds(updateDoc(doc(as("theo"), "bills", "dinner"), { "paid.theo": serverTimestamp() }));
  });

  test("amounts and people can't change after the fact", async () => {
    await seedBill();
    await assertFails(edit(as("maya"), { totalCents: 9000 }));
    await assertFails(edit(as("maya"), { "shares.theo.amountCents": 1 }));
    await assertFails(edit(as("maya"), { participantIds: ["maya", "theo"] }));
  });

  test("edits must be valid and stamped by the server", async () => {
    await seedBill();
    await assertFails(edit(as("maya"), { title: "" }));
    await assertFails(updateDoc(doc(as("maya"), "bills", "dinner"), { title: "No stamp" }));
    await assertFails(edit(as("maya"), { title: "Sneaky", "paid.theo": serverTimestamp() }));
  });

  test("only the creator can delete a bill", async () => {
    await seedBill();
    await assertFails(deleteDoc(doc(as("theo"), "bills", "dinner")));
    await assertSucceeds(deleteDoc(doc(as("maya"), "bills", "dinner")));
  });
});
