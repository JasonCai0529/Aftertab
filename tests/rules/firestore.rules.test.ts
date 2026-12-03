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
import { afterAll, beforeAll, beforeEach, describe, test } from "vitest";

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

describe("adding a bill", () => {
  const add = (db: Firestore, data: Record<string, unknown>) => setDoc(doc(db, "bills", "b"), data);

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
