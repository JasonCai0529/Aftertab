// The ways to start a bill from something you already have: a link (the Apple Pay automation),
// a bank file, and a receipt photo. Claude is never called: /api/scan is stood in for.

import { expect, test, type Page, type Route } from "@playwright/test";
import { addPerson, befriend, signUp } from "./helpers";

// A 1×1 PNG: enough for the browser to shrink and send.
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

function daysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const pad = (x: number) => String(x).padStart(2, "0");
  const [y, m, day] = [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())];
  return { iso: `${y}-${m}-${day}`, us: `${m}/${day}/${y}` };
}

// A card's activity download, newest first: six purchases, a payment and a refund.
const rows: [number, string, string, string][] = [
  [2, "SQ *LULA CAFE", "Sale", "-86.40"],
  [3, "LYFT   *RIDE SUN 8PM", "Sale", "-24.10"],
  [4, "BLUE BOTTLE COFFEE", "Sale", "-18.40"],
  [5, "AUTOMATIC PAYMENT - THANK", "Payment", "500.00"],
  [9, "TST* SUSHI RAN", "Sale", "-148.00"],
  [10, "TRADER JOE S #552", "Sale", "-63.27"],
  [11, "REFUND: TARGET 00012345", "Return", "12.99"],
  [12, "AIRBNB * HMXYZ123", "Sale", "-412.88"],
];
const CSV = [
  "Transaction Date,Post Date,Description,Category,Type,Amount,Memo",
  ...rows.map(([ago, what, type, amount]) => `${daysAgo(ago).us},${daysAgo(ago - 1).us},${what},,${type},${amount},`),
].join("\n");

const RECEIPT = {
  kind: "receipt",
  merchant: "Lula Cafe",
  date: daysAgo(2).iso,
  currency: "USD",
  totalCents: 6110,
  category: "food",
  items: [
    { name: "Burger", amountCents: 1800 },
    { name: "Kale salad", amountCents: 1400 },
    { name: "Fries", amountCents: 600 },
    { name: "Lemonade (2)", amountCents: 900 },
  ],
  adjustments: [
    { name: "Tax", amountCents: 470 },
    { name: "Tip", amountCents: 940 },
  ],
  remaining: 29,
};

/** Stands in for the scanning service. Pass a promise to hold the answer back until it settles. */
async function stubScan(page: Page, result: object, hold?: Promise<void>) {
  const requests: { auth: string | undefined; body: Record<string, unknown> }[] = [];
  await page.route("**/api/scan", async (route: Route) => {
    requests.push({ auth: route.request().headers().authorization, body: route.request().postDataJSON() });
    await hold;
    await route.fulfill({ json: result });
  });
  return requests;
}

const person = (page: Page, name: string) => page.locator("#people .person", { hasText: name });

test("a link fills in the form, like the Apple Pay automation", async ({ browser }) => {
  const maya = await signUp(browser, "Maya");
  const theo = await signUp(browser, "Theo");
  await befriend(maya, theo);
  const m = maya.page;

  await m.goto("/new?from=applepay&amount=%2418.40&title=Blue%20Bottle%20Coffee");
  await expect(m.getByText("From your Apple Pay payment")).toBeVisible();
  await expect(m.getByLabel("What was it for?")).toHaveValue("Blue Bottle Coffee");
  await expect(m.getByLabel("Total")).toHaveValue("18.40");
  await expect(m.getByRole("radio", { name: "Food & drink" })).toBeChecked();
  await addPerson(m, theo);
  await expect(person(m, "Theo")).toContainText("$9.20");
  await m.getByRole("button", { name: "Add bill" }).click();
  await expect(m).toHaveURL(/\/bills\/[\w-]+$/);
  await expect(m.getByRole("heading", { name: "Blue Bottle Coffee" })).toBeVisible();

  // A name with "&" in it, typed into a link by hand without encoding it.
  await m.goto("/new?title=Barnes & Noble&amount=42.50&category=supplies");
  await expect(m.getByText("Filled in from a link")).toBeVisible();
  await expect(m.getByLabel("What was it for?")).toHaveValue("Barnes & Noble");
  await expect(m.getByRole("radio", { name: "Supplies" })).toBeChecked();
  await m.getByRole("button", { name: "Start over" }).click();
  await expect(m).toHaveURL(/\/new$/);
  await expect(m.getByLabel("What was it for?")).toHaveValue("");
  await expect(m.getByRole("button", { name: /Scan a receipt/ })).toBeVisible();

  // The setup guide links to the same form.
  await m.getByRole("link", { name: /After Apple Pay/ }).click();
  await expect(m.getByRole("heading", { name: "Split Apple Pay payments as you go" })).toBeVisible();
  await expect(m.getByLabel("Link to paste")).toHaveValue(/\/new\?from=applepay&amount=AMOUNT&title=MERCHANT$/);
  await m.getByRole("link", { name: "See what opens" }).click();
  await expect(m.getByLabel("What was it for?")).toHaveValue("Blue Bottle Coffee");
});

test("importing a bank file, then adding the shared payments one after another", async ({ browser }) => {
  test.setTimeout(90_000);
  const maya = await signUp(browser, "Maya");
  const theo = await signUp(browser, "Theo");
  const sam = await signUp(browser, "Sam");
  await befriend(maya, theo);
  await befriend(maya, sam);
  const m = maya.page;

  await m.goto("/new");
  await m.getByRole("link", { name: /Import from your bank/ }).click();
  await expect(m).toHaveURL(/\/new\/import$/);
  await m.getByTestId("import-input").setInputFiles({ name: "activity.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) });
  await expect(m.getByText("activity.csv")).toBeVisible();
  await expect(m.getByText(/^6 payments/)).toBeVisible();

  // Spending only, until asked for everything. Names are tidied; the bank's text stays underneath.
  const rowsShown = m.locator("label.txn");
  await expect(rowsShown).toHaveCount(6);
  await expect(rowsShown.filter({ hasText: "Trader Joe's" })).toContainText("TRADER JOE S #552");
  await expect(rowsShown.filter({ hasText: "Airbnb" })).toContainText("$412.88");
  await m.locator(".import-tools label", { hasText: "Everything" }).click();
  await expect(rowsShown).toHaveCount(8);
  await expect(rowsShown.filter({ hasText: "Refund" })).toContainText("+$12.99");
  await m.locator(".import-tools label", { hasText: "Spending" }).click();
  await m.getByRole("searchbox", { name: "Search payments" }).fill("sushi");
  await expect(rowsShown).toHaveCount(1);
  await m.getByRole("searchbox", { name: "Search payments" }).fill("");

  for (const name of ["Lula Cafe", "Blue Bottle Coffee", "Sushi Ran"]) await rowsShown.filter({ hasText: name }).click();
  await expect(m.locator(".import-bar")).toContainText("3 selected");
  await expect(m.locator(".import-bar")).toContainText("$252.80 in all");
  await m.getByRole("button", { name: "Split 3 bills" }).click();

  // One at a time, each already filled in.
  await expect(m.getByText("Bill 1 of 3 from your import")).toBeVisible();
  await expect(m.getByLabel("What was it for?")).toHaveValue("Lula Cafe");
  await expect(m.getByLabel("Total")).toHaveValue("86.40");
  await expect(m.getByLabel("Date")).toHaveValue(daysAgo(2).iso);
  await expect(m.getByRole("button", { name: "Same people as last time" })).toHaveCount(0);
  await addPerson(m, theo);
  await addPerson(m, sam);
  await m.getByRole("button", { name: "Add bill" }).click();
  await expect(m.getByText("Bill added. 2 more to go.")).toBeVisible();

  await expect(m.getByText("Bill 2 of 3 from your import")).toBeVisible();
  await expect(m.getByLabel("What was it for?")).toHaveValue("Blue Bottle Coffee");
  await expect(m.locator("#people .person")).toHaveCount(1); // a fresh form
  await m.getByRole("button", { name: "Skip this one" }).click();

  await expect(m.getByText("Bill 3 of 3 from your import")).toBeVisible();
  await expect(m.getByLabel("What was it for?")).toHaveValue("Sushi Ran");
  await m.getByRole("button", { name: "Same people as last time" }).click();
  await expect(m.locator("#people .person")).toHaveCount(3);
  await expect(person(m, "Sam")).toContainText(/\$49\.3[34]/);
  await m.getByRole("button", { name: "Add bill" }).click();
  await expect(m.getByText("Bill added. That was the last one.")).toBeVisible();
  await expect(m).toHaveURL(/\/bills\/[\w-]+$/);
  await expect(m.getByRole("heading", { name: "Sushi Ran" })).toBeVisible();

  // Back on the import, what was added is marked so it isn't added twice.
  await m.goto("/new/import");
  await expect(m.getByText("activity.csv")).toBeVisible();
  await expect(rowsShown.filter({ hasText: "Already a bill" })).toHaveCount(2);
  await expect(m.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await expect(rowsShown.filter({ hasText: "Blue Bottle Coffee" })).not.toContainText("Already a bill");

  // Theo and Sam see both bills.
  await theo.page.goto("/bills");
  await expect(theo.page.getByText("Lula Cafe")).toBeVisible();
  await expect(theo.page.getByText("Sushi Ran")).toBeVisible();
});

test("a receipt photo fills in the bill, and it splits by what each person had", async ({ browser }) => {
  test.setTimeout(90_000);
  const maya = await signUp(browser, "Maya");
  const theo = await signUp(browser, "Theo");
  const sam = await signUp(browser, "Sam");
  await befriend(maya, theo);
  await befriend(maya, sam);
  const m = maya.page;

  await m.goto("/new");
  await addPerson(m, theo);
  await addPerson(m, sam);
  let answer = () => {};
  const requests = await stubScan(m, RECEIPT, new Promise((resolve) => (answer = resolve)));
  await m.getByTestId("scan-input").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PIXEL });
  await expect(m.getByText("Reading receipt.png…")).toBeVisible();

  // Typing while it reads: what was typed is kept.
  await m.getByLabel("What was it for?").fill("Lula, Friday");
  answer();
  await expect(m.getByText("Filled in from receipt.png")).toBeVisible();
  await expect(m.getByLabel("What was it for?")).toHaveValue("Lula, Friday");
  await expect(m.getByLabel("Total")).toHaveValue("61.10");
  await expect(m.getByLabel("Date")).toHaveValue(daysAgo(2).iso);
  await expect(m.getByRole("radio", { name: "By item" })).toBeChecked();
  expect(requests).toHaveLength(1);
  expect(requests[0]!.auth).toMatch(/^Bearer \S+/);
  expect(requests[0]!.body).toMatchObject({ mediaType: "image/jpeg", today: daysAgo(0).iso });

  // Maya had the burger, Theo the salad, Theo and Sam the lemonade. Nobody tapped on the
  // fries, so everyone shares them. Tax and tip follow what each person had.
  await m.getByRole("button", { name: "Maya had Burger" }).click();
  await m.getByRole("button", { name: "Theo had Kale salad" }).click();
  await m.getByRole("button", { name: "Theo had Lemonade (2)" }).click();
  await m.getByRole("button", { name: "Sam had Lemonade (2)" }).click();
  await expect(m.locator(".item", { hasText: "Fries" })).toContainText("Shared by everyone");
  await expect(person(m, "Maya")).toContainText("$26.00");
  await expect(person(m, "Theo")).toContainText("$26.65");
  await expect(person(m, "Sam")).toContainText("$8.45");

  // Someone on nothing at all can't be saved.
  await m.getByRole("button", { name: "Theo had Fries" }).click();
  await m.getByRole("button", { name: "Theo had Burger" }).click();
  await m.getByRole("button", { name: "Maya had Burger" }).click();
  await expect(m.locator("#split-note")).toHaveText(/You're not on any item yet/);
  await m.getByRole("button", { name: "Add bill" }).click();
  await expect(m.locator("#bill-error")).toHaveText(/You're not on any item yet/);
  await m.getByRole("button", { name: "Maya had Burger" }).click();
  await m.getByRole("button", { name: "Theo had Burger" }).click();
  await m.getByRole("button", { name: "Theo had Fries" }).click();
  await expect(person(m, "Maya")).toContainText("$26.00");

  await m.getByRole("button", { name: "Add bill" }).click();
  await expect(m).toHaveURL(/\/bills\/[\w-]+$/);
  await expect(m.locator(".receipt-line", { hasText: "Theo" })).toContainText("$26.65");
  await expect(m.locator(".receipt-line", { hasText: "Sam" })).toContainText("$8.45");

  // Undo puts the form back the way it was.
  await m.goto("/new");
  await stubScan(m, RECEIPT);
  await m.getByTestId("scan-input").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PIXEL });
  await expect(m.getByLabel("What was it for?")).toHaveValue("Lula Cafe");
  await m.getByRole("button", { name: "Undo" }).click();
  await expect(m.getByLabel("What was it for?")).toHaveValue("");
  await expect(m.getByLabel("Total")).toHaveValue("");
  await expect(m.getByRole("radio", { name: "By item" })).toHaveCount(0);
});

test("statements, dropped files, and scanning that can't be done", async ({ browser, request }) => {
  const maya = await signUp(browser, "Maya");
  const m = maya.page;

  // The scanning service turns away anyone not signed in.
  const anonymous = await request.post("/api/scan", { data: { mediaType: "image/png", data: "AAAA", today: daysAgo(0).iso } });
  expect(anonymous.status()).toBe(401);

  // Signed in, but this server has no key for Claude: say so plainly.
  await m.goto("/new");
  await m.getByTestId("scan-input").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PIXEL });
  await expect(m.getByText("Couldn't use receipt.png")).toBeVisible();
  await expect(m.getByText("Receipt scanning isn't set up on this server yet.")).toBeVisible();
  await m.getByRole("button", { name: "Type it in instead" }).click();
  await expect(m.getByRole("button", { name: /Scan a receipt/ })).toBeVisible();

  // A file of the wrong kind.
  await m.getByTestId("scan-input").setInputFiles({ name: "notes.zip", mimeType: "application/zip", buffer: Buffer.from("PK") });
  await expect(m.getByText("That kind of file can't be used.", { exact: false })).toBeVisible();

  // A bank file dropped on the form opens the import with it.
  await m.evaluate((csv) => {
    const files = new DataTransfer();
    files.items.add(new File([csv], "dropped.csv", { type: "text/csv" }));
    window.dispatchEvent(new DragEvent("dragenter", { dataTransfer: files }));
    window.dispatchEvent(new DragEvent("drop", { dataTransfer: files, cancelable: true }));
  }, CSV);
  await expect(m).toHaveURL(/\/new\/import$/);
  await expect(m.getByText("dropped.csv")).toBeVisible();
  await expect(m.locator("label.txn")).toHaveCount(6);

  // A screenshot of a statement is read into the same list.
  await m.getByRole("button", { name: "Use another file" }).click();
  await stubScan(m, {
    kind: "transactions",
    transactions: [
      { date: daysAgo(3).iso, description: "SQ *TARTINE BAKERY", amountCents: 3450, direction: "out" },
      { date: daysAgo(4).iso, description: "VENMO CASHOUT", amountCents: 2000, direction: "in" },
    ],
    remaining: 28,
  });
  await m.getByTestId("import-input").setInputFiles({ name: "statement.png", mimeType: "image/png", buffer: PIXEL });
  await expect(m.getByText("statement.png")).toBeVisible();
  await expect(m.locator("label.txn")).toHaveCount(1);
  await expect(m.locator("label.txn")).toContainText("Tartine Bakery");
});
