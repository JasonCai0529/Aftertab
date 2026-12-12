// The daily receipt-scan limit: the rules for scanUsage/{uid}, and api/scan.ts counting
// through the emulator's REST API the way it does against the real Firestore.

import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, setDoc, Timestamp, updateDoc, type Firestore } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { DAILY_SCANS, takeScanFromFirestore } from "../../api/scan";

// The emulator's own project: its REST API and the test SDK then see the same data.
const PROJECT = "demo-aftertab";
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT,
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 },
  });
});
afterAll(() => env.cleanup());
beforeEach(() => env.clearFirestore());

const as = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore;

function midnightUTC(offsetDays = 0): Timestamp {
  const now = new Date();
  return Timestamp.fromDate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offsetDays)));
}

async function seed(uid: string, data: Record<string, unknown>) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore() as unknown as Firestore, "scanUsage", uid), data);
  });
}

describe("scanUsage rules", () => {
  test("the first scan of the day starts at one", async () => {
    await assertSucceeds(setDoc(doc(as("maya"), "scanUsage", "maya"), { day: midnightUTC(), count: 1 }));
    await assertSucceeds(getDoc(doc(as("maya"), "scanUsage", "maya")));
  });

  test("nobody else can see or touch it", async () => {
    await seed("maya", { day: midnightUTC(), count: 3 });
    await assertFails(getDoc(doc(as("theo"), "scanUsage", "maya")));
    await assertFails(setDoc(doc(as("theo"), "scanUsage", "maya"), { day: midnightUTC(), count: 1 }));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore() as unknown as Firestore, "scanUsage", "maya")));
  });

  test("counts up one at a time, and can't be reset or deleted", async () => {
    await seed("maya", { day: midnightUTC(), count: 3 });
    const ref = doc(as("maya"), "scanUsage", "maya");
    await assertFails(updateDoc(ref, { count: 1 }));
    await assertFails(updateDoc(ref, { count: 3 }));
    await assertFails(updateDoc(ref, { count: 5 }));
    await assertFails(updateDoc(ref, { day: midnightUTC(1), count: 1 }));
    await assertFails(deleteDoc(ref));
    await assertSucceeds(updateDoc(ref, { count: 4 }));
  });

  test("a new day starts again at one", async () => {
    await seed("maya", { day: midnightUTC(-1), count: DAILY_SCANS });
    const ref = doc(as("maya"), "scanUsage", "maya");
    await assertFails(updateDoc(ref, { count: DAILY_SCANS + 1 }));
    await assertSucceeds(updateDoc(ref, { day: midnightUTC(), count: 1 }));
  });

  test("stops at the daily limit", async () => {
    await seed("maya", { day: midnightUTC(), count: DAILY_SCANS - 1 });
    const ref = doc(as("maya"), "scanUsage", "maya");
    await assertSucceeds(updateDoc(ref, { count: DAILY_SCANS }));
    await assertFails(updateDoc(ref, { count: DAILY_SCANS + 1 }));
  });

  test("only today, and nothing else stored", async () => {
    await assertFails(setDoc(doc(as("maya"), "scanUsage", "maya"), { day: midnightUTC(-1), count: 1 }));
    await assertFails(setDoc(doc(as("maya"), "scanUsage", "maya"), { day: midnightUTC(), count: 2 }));
    await assertFails(setDoc(doc(as("maya"), "scanUsage", "maya"), { day: midnightUTC(), count: 1, note: "x" }));
  });
});

/** An unsigned ID token, which the emulator accepts. */
function emulatorToken(uid: string): string {
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  return `${part({ alg: "none", typ: "JWT" })}.${part({
    iss: `https://securetoken.google.com/${PROJECT}`,
    aud: PROJECT,
    sub: uid,
    user_id: uid,
    iat: now,
    exp: now + 3600,
    auth_time: now,
    firebase: { sign_in_provider: "password", identities: {} },
  })}.`;
}

describe("counting scans through the REST API", () => {
  const url = (uid: string) =>
    `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/scanUsage/${uid}`;

  test("counts down to the limit, then refuses", async () => {
    const take = () => takeScanFromFirestore("maya", emulatorToken("maya"), { url: url("maya") });
    expect(await take()).toBe(DAILY_SCANS - 1);
    expect(await take()).toBe(DAILY_SCANS - 2);
    await seed("maya", { day: midnightUTC(), count: DAILY_SCANS - 1 });
    expect(await take()).toBe(0);
    expect(await take()).toBeNull();
  });

  test("yesterday's count doesn't carry over", async () => {
    await seed("maya", { day: midnightUTC(-1), count: DAILY_SCANS });
    expect(await takeScanFromFirestore("maya", emulatorToken("maya"), { url: url("maya") })).toBe(DAILY_SCANS - 1);
  });

  test("scans at the same moment are each counted", async () => {
    const token = emulatorToken("theo");
    const results = await Promise.all(
      Array.from({ length: 3 }, () => takeScanFromFirestore("theo", token, { url: url("theo") }).catch(() => "busy"))
    );
    const counted = results.filter((r) => typeof r === "number").length;
    let stored: number | undefined;
    await env.withSecurityRulesDisabled(async (ctx) => {
      stored = (await getDoc(doc(ctx.firestore() as unknown as Firestore, "scanUsage", "theo"))).data()?.count;
    });
    expect(stored).toBe(counted);
    expect(counted).toBeGreaterThan(0);
  });

  test("can't count against someone else", async () => {
    await expect(takeScanFromFirestore("maya", emulatorToken("theo"), { url: url("maya") })).rejects.toThrow();
  });
});
