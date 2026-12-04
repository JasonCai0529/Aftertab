// Clicks through the whole app with three people, each in their own browser window.
// Run with `npm run test:e2e` (starts the emulators and a dev server).

import { expect, test, type Browser, type Page } from "@playwright/test";

const run = Date.now().toString(36).slice(-5);

interface User {
  name: string;
  username: string;
  page: Page;
}

async function signUp(browser: Browser, name: string): Promise<User> {
  const page = await (await browser.newContext()).newPage();
  const username = `${name.toLowerCase()}_${run}`;
  page.on("pageerror", (err) => {
    throw err;
  });
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") console.log(`[${name}] ${msg.type()}: ${msg.text()}`);
  });
  await page.goto("/");
  await expect(page).toHaveURL(/\/signin/);
  await page.getByRole("tab", { name: "Create account" }).click();
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Email").fill(`${username}@test.dev`);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText(`Hi, ${name}`)).toBeVisible();
  return { name, username, page };
}

/** From the People page: find someone by username and send them a friend request. */
async function sendRequest(from: User, to: User) {
  await from.page.goto("/people");
  await from.page.getByRole("combobox", { name: "Find people by username" }).fill(to.username);
  await from.page.getByRole("option", { name: new RegExp(to.username) }).click();
  await expect(from.page.getByText(`Friend request sent to ${to.name}.`)).toBeVisible();
}

/** `a` sends `b` a friend request, and `b` accepts it. */
async function befriend(a: User, b: User) {
  await sendRequest(a, b);
  await b.page.goto("/people");
  await b.page.getByRole("button", { name: `Accept ${a.name}'s friend request` }).click();
  await expect(b.page.getByText(`You and ${a.name} are now friends.`)).toBeVisible();
}

/** On the new-bill form: pick a friend from the dropdown. */
async function addPerson(page: Page, who: User) {
  await page.getByRole("combobox", { name: "Add a friend" }).fill(who.name);
  await page.getByRole("option", { name: new RegExp(who.username) }).click();
}

test("splitting, paying, undoing, editing and settling up", async ({ browser }) => {
  test.setTimeout(120_000);
  const maya = await signUp(browser, "Maya");
  const theo = await signUp(browser, "Theo");
  const sam = await signUp(browser, "Sam");

  // ---- Bills are only among friends. Maya has none yet. ----
  const m = maya.page;
  await m.goto("/new");
  await expect(m.getByText("You can split bills with your friends.")).toBeVisible();
  await befriend(maya, theo);
  await befriend(maya, sam);
  await m.goto("/people");
  const friendsPanel = m.locator("section", { has: m.getByRole("heading", { name: /Friends/ }) });
  await expect(friendsPanel.locator(".person-row-name")).toHaveText(["Sam", "Theo"]); // alphabetical

  // ---- Maya adds a bill split three ways. Cents are never lost. ----
  await m.getByRole("link", { name: "New bill" }).first().click();
  // The dropdown lists every friend, alphabetically, before anything is typed.
  await m.getByRole("combobox", { name: "Add a friend" }).click();
  await expect(m.getByRole("option")).toHaveText([/Sam/, /Theo/]);
  await m.keyboard.press("Escape");
  await m.getByLabel("What was it for?").fill("Friday dinner <img src=x onerror=alert(1)>");
  await m.getByLabel("Total").fill("86.41");
  await addPerson(m, theo);
  await addPerson(m, sam);
  await m.locator(".tag-input input").fill("Chicago trip");
  await m.locator(".tag-input input").press("Enter");
  await expect(m.locator(".tag-input .tag")).toHaveText(["Chicago trip×"]);
  await expect(m.locator("#split-note")).toHaveText("$28.80 to $28.81 each");
  const preview = m.locator(".preview");
  await expect(preview.getByText("$86.41")).toBeVisible();
  await m.getByRole("button", { name: "Add bill" }).click();

  await expect(m).toHaveURL(/\/bills\/[\w-]+$/);
  const billUrl = new URL(m.url()).pathname;
  // Markup in a title shows up as text, not as an element.
  await expect(m.getByRole("heading", { name: "Friday dinner <img src=x onerror=alert(1)>" })).toBeVisible();
  await expect(m.locator(".receipt img")).toHaveCount(0);
  await expect(m.getByText("1 of 3 paid")).toBeVisible();

  // ---- Theo sees it under To pay and pays; Maya's open page updates live. ----
  const t = theo.page;
  await t.goto("/");
  const toPay = t.locator("section", { has: t.getByRole("heading", { name: "To pay" }) });
  await expect(toPay.getByText("$28.80")).toBeVisible();
  await expect(t.getByRole("heading", { name: "You owe $28.80" })).toBeVisible();
  await toPay.getByRole("link", { name: /Friday dinner/ }).click();
  await t.getByRole("button", { name: "I paid my share" }).click();
  await expect(t.getByText("Your share is marked paid.")).toBeVisible();
  await expect(m.getByText("2 of 3 paid")).toBeVisible();

  // ---- Maya marks Sam paid (cash), then undoes it. ----
  await m.getByRole("button", { name: "Mark Sam paid" }).click();
  await expect(m.getByText("3 of 3 paid")).toBeVisible();
  const samLine = m.locator(".receipt-line", { hasText: "Sam" });
  await samLine.getByRole("button", { name: "Undo" }).click();
  await m.getByRole("dialog").getByRole("button", { name: "Mark unpaid" }).click();
  await expect(m.getByText("2 of 3 paid")).toBeVisible();

  // Theo can't mark Sam, and can't edit or delete Maya's bill.
  await expect(t.getByRole("button", { name: "Mark Sam paid" })).toHaveCount(0);
  await expect(t.getByRole("link", { name: "Edit details" })).toHaveCount(0);

  // ---- Maya fixes the title. ----
  await m.getByRole("link", { name: "Edit details" }).click();
  await m.getByLabel("What was it for?").fill("Friday dinner at Lula's");
  await m.getByRole("radio", { name: "Entertainment" }).check();
  await m.getByRole("button", { name: "Save changes" }).click();
  await expect(m.getByRole("heading", { name: "Friday dinner at Lula's" })).toBeVisible();
  await expect(m.getByText("Entertainment", { exact: true })).toBeVisible();
  await expect(t.getByRole("heading", { name: "Friday dinner at Lula's" })).toBeVisible(); // live for Theo too

  // ---- Theo adds groceries with custom amounts. Maya is already his friend: she asked, he accepted. ----
  await t.goto("/new");
  await t.getByLabel("What was it for?").fill("Groceries");
  await t.getByLabel("Total").fill("50");
  await t.getByRole("button", { name: /Add Maya/ }).click(); // recent people who are friends
  await t.locator(".tag-input input").fill("chicago TRIP"); // same tag, any case
  await t.locator(".tag-input input").press("Enter");
  await t.getByRole("radio", { name: "Custom amounts" }).check();
  await expect(t.getByLabel("Maya's share")).toHaveValue("25.00");
  await t.getByLabel("Maya's share").fill("30");
  await expect(t.locator("#split-note")).toHaveText("$5.00 over the total");
  await t.getByRole("button", { name: "Add bill" }).click();
  await expect(t.getByRole("alert")).toHaveText("Shares are $5.00 over the total.");
  await t.getByLabel("Theo's share").fill("20");
  await t.getByRole("button", { name: "Add bill" }).click();
  await expect(t.getByText("1 of 2 paid")).toBeVisible();

  // ---- Maya's balance with Theo: he paid dinner, she owes $30 for groceries. Settle up. ----
  await m.getByRole("link", { name: "People" }).click();
  await expect(m.getByRole("link", { name: /Theo.*You owe Theo \$30\.00/ })).toBeVisible();
  await expect(m.getByRole("link", { name: /Sam.*Sam owes you \$28\.80/ })).toBeVisible();
  await m.getByRole("link", { name: /Theo/ }).click();
  await m.getByRole("button", { name: "Settle up" }).click();
  const dialog = m.getByRole("dialog");
  await expect(dialog.getByText("You paid Theo $30.00")).toBeVisible();
  await dialog.getByRole("button", { name: "Settle up" }).click();
  await expect(m.getByText("Settled up", { exact: true })).toBeVisible();
  await t.goto("/");
  await expect(t.getByRole("heading", { name: "You're all settled up" })).toBeVisible();

  // ---- Both bills are grouped under the tag, whoever added them. ----
  await m.getByRole("link", { name: "Tags" }).click();
  await m.getByRole("link", { name: /Chicago trip.*2 bills/ }).click();
  await expect(m.getByRole("heading", { name: "Chicago trip" })).toBeVisible();
  await expect(m.locator(".bill-row")).toHaveCount(2);
  await expect(m.locator(".tag-summary").getByText("$136.41")).toBeVisible(); // 86.41 + 50

  // ---- Search on the Bills page. ----
  await m.goto("/bills");
  await m.getByRole("searchbox", { name: "Search bills" }).fill("groceries");
  await expect(m.locator(".bill-row")).toHaveCount(1);
  await m.getByRole("searchbox", { name: "Search bills" }).fill("sam lula");
  await expect(m.locator(".bill-row")).toHaveCount(1);
  await expect(m.locator(".bill-row-title mark")).toHaveText(["Lula's"]);
  await expect(m.locator(".bill-row-why")).toHaveText("Matched Sam");
  await m.getByRole("searchbox", { name: "Search bills" }).fill("#chicago");
  await expect(m.locator(".bill-row")).toHaveCount(2);
  await expect(m.locator(".tag.is-hit")).toHaveCount(2);
  // Amounts: Groceries came to $50, dinner $86.41.
  await m.getByRole("searchbox", { name: "Search bills" }).fill(">60");
  await expect(m.locator(".bill-row-title")).toHaveText(["Friday dinner at Lula's"]);
  await m.getByRole("searchbox", { name: "Search bills" }).fill("$50");
  await expect(m.locator(".bill-row-title")).toHaveText(["Groceries"]);
  await expect(m.locator(".bill-row-why")).toHaveText("Matched $50.00 total");
  await m.getByRole("searchbox", { name: "Search bills" }).fill("nothing like this");
  await expect(m.getByText('No bills match "nothing like this".')).toBeVisible();

  // ---- Only the bills Maya added, or only the ones others added. ----
  await m.getByRole("searchbox", { name: "Search bills" }).fill("");
  await expect(m.locator(".bill-row")).toHaveCount(2);
  await m.getByRole("link", { name: "Added by me" }).click();
  await expect(m).toHaveURL(/by=me/);
  await expect(m.locator(".bill-row-title")).toHaveText(["Friday dinner at Lula's"]);
  await expect(m.getByRole("link", { name: "Added by me" })).toHaveAttribute("aria-current", "page");
  await m.getByRole("link", { name: "Added by others" }).click();
  await expect(m.locator(".bill-row-title")).toHaveText(["Groceries"]);
  await m.getByRole("searchbox", { name: "Search bills" }).fill("lula");
  await expect(m.getByText('No bills match "lula" among the ones others added.')).toBeVisible();
  await m.getByRole("link", { name: "Added by anyone" }).click();
  await expect(m.locator(".bill-row-title")).toHaveText(["Friday dinner at Lula's"]);
  await expect(m).not.toHaveURL(/by=/);

  // ---- Sam renames himself in Settings; Maya sees the new name. ----
  const s = sam.page;
  await s.getByRole("link", { name: /Settings for Sam/ }).click();
  await s.getByLabel("Display name").fill("Samuel");
  await s.getByRole("button", { name: "Save name" }).click();
  await expect(s.getByText("Name updated.", { exact: false })).toBeVisible();
  await m.goto(billUrl);
  await expect(m.locator(".receipt-line", { hasText: "Samuel" })).toBeVisible();

  // ---- Maya removes Sam: their bill stays, but Sam can't be added to new ones. ----
  await m.goto("/people");
  await m.getByRole("button", { name: "Remove Samuel from friends" }).click();
  await m.getByRole("dialog").getByRole("button", { name: "Remove friend" }).click();
  const others = m.locator("section", { has: m.getByRole("heading", { name: "Others you've split with" }) });
  await expect(others.getByRole("button", { name: "Send Samuel a friend request" })).toBeVisible();
  await m.goto("/new");
  await m.getByRole("combobox", { name: "Add a friend" }).fill("sam");
  await expect(m.getByText('None of your friends match "sam".')).toBeVisible();
  await m.goto(billUrl);

  // ---- People outside a bill can't open it. ----
  const priya = await signUp(browser, "Priya");
  await priya.page.goto(billUrl);
  await expect(priya.page.getByRole("heading", { name: "Bill not found" })).toBeVisible();

  // ---- Maya deletes the dinner. ----
  await m.getByRole("button", { name: "Delete bill" }).click();
  await m.getByRole("dialog").getByRole("button", { name: "Delete bill" }).click();
  await expect(m).toHaveURL(/\/bills$/);
  await expect(m.getByText("Friday dinner at Lula's")).toHaveCount(0);

  // ---- Signing out goes back to the sign-in page and stays there. ----
  await s.getByRole("button", { name: "Sign out" }).click();
  await expect(s).toHaveURL(/\/signin/);
  await s.goto("/people");
  await expect(s).toHaveURL(/\/signin\?next=%2Fpeople/);
});

test("signing in and forgotten passwords", async ({ browser }) => {
  const { page, username } = await signUp(browser, "Ada");
  await page.getByRole("link", { name: /Settings for Ada/ }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/signin/);

  await page.getByLabel("Email").fill(`${username}@test.dev`);
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("That email and password don't match an account.");

  await page.getByRole("button", { name: "Forgot password?" }).click();
  await expect(page.getByText(/a reset link is on its way/)).toBeVisible();

  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Hi, Ada")).toBeVisible();

  // Changing the password needs the current one.
  await page.getByRole("link", { name: /Settings for Ada/ }).click();
  await page.getByLabel("Current password").fill("not-it");
  await page.getByLabel("New password").fill("newpassword456");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByRole("alert")).toHaveText("Your current password isn't right.");
  await page.getByLabel("Current password").fill("password123");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Password changed.")).toBeVisible();

  // A deep link survives signing in.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/signin$/);
  await page.goto("/people");
  await page.getByLabel("Email").fill(`${username}@test.dev`);
  await page.getByLabel("Password").fill("newpassword456");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "People" })).toBeVisible();
});

test("after paying, go straight on to the next bill", async ({ browser }) => {
  const maya = await signUp(browser, "Mira");
  const theo = await signUp(browser, "Tom");
  await befriend(maya, theo);

  // Mira adds two bills Tom owes on: an older lunch and a newer taxi.
  const m = maya.page;
  for (const [title, total, date] of [
    ["Lunch", "20", "2026-01-10"],
    ["Taxi", "30", "2026-01-12"],
  ] as const) {
    await m.goto("/new");
    await m.getByLabel("What was it for?").fill(title);
    await m.getByLabel("Total").fill(total);
    await m.getByLabel("Date").fill(date);
    await addPerson(m, theo);
    await m.getByRole("button", { name: "Add bill" }).click();
    await expect(m).toHaveURL(/\/bills\/[\w-]+$/);
  }
  // Mira added both, so there's nothing for her to pay next.
  await expect(m.getByRole("navigation", { name: "Next bill to pay" })).toHaveCount(0);

  // Tom starts from the newest bill; the next one is waiting at the bottom.
  const t = theo.page;
  await t.goto("/");
  await t.getByRole("link", { name: /Taxi/ }).first().click();
  const next = t.getByRole("navigation", { name: "Next bill to pay" });
  await expect(next).toContainText("Lunch");
  await expect(next).toContainText("$10.00");
  await expect(next).not.toHaveClass(/is-primary/);
  await t.getByRole("button", { name: "I paid my share" }).click();
  await expect(next).toHaveClass(/is-primary/); // paid: moving on is the main action now
  await next.getByRole("link").click();

  await expect(t.getByRole("heading", { name: "Lunch" })).toBeVisible();
  await expect(next).toHaveCount(0); // nothing after this one
  await t.getByRole("button", { name: "I paid my share" }).click();
  await expect(t.getByText("That's everything paid.")).toBeVisible();
});

test("friendship goes both ways: request, then accept", async ({ browser }) => {
  test.setTimeout(90_000);
  const ana = await signUp(browser, "Ana");
  const ben = await signUp(browser, "Ben");
  const a = ana.page;
  const b = ben.page;

  // Ana asks Ben. Until he accepts, she can't split a bill with him.
  await sendRequest(ana, ben);
  const sent = a.locator("section", { has: a.getByRole("heading", { name: /Sent requests/ }) });
  await expect(sent.locator(".person-row-name")).toHaveText([ben.name]);
  await a.goto("/new");
  await expect(a.getByText("You can split bills with your friends.")).toBeVisible();

  // She changes her mind, then asks again.
  await a.goto("/people");
  await a.getByRole("button", { name: `Cancel friend request to ${ben.name}` }).click();
  await expect(a.getByRole("heading", { name: /Sent requests/ })).toHaveCount(0);
  await sendRequest(ana, ben);

  // Ben sees it from any page, and declines.
  await b.goto("/");
  await expect(b.getByRole("link", { name: /People\s*1 new friend request/ })).toBeVisible();
  await b.getByRole("link", { name: /People/ }).click();
  await b.getByRole("button", { name: `Decline ${ana.name}'s friend request` }).click();
  await expect(b.getByText(`Declined ${ana.name}'s friend request.`)).toBeVisible();
  await expect(a.getByRole("heading", { name: /Sent requests/ })).toHaveCount(0); // live for Ana

  // Ben asks Ana himself; searching shows his request is waiting for her.
  await sendRequest(ben, ana);
  await a.getByRole("combobox", { name: "Find people by username" }).fill(ben.username);
  await expect(a.getByRole("option", { name: new RegExp(ben.username) })).toContainText("Accept request");
  await a.getByRole("option", { name: new RegExp(ben.username) }).click(); // picking him accepts
  await expect(a.getByText(`You and ${ben.name} are now friends.`)).toBeVisible();

  // Both are on each other's lists, and either can start a bill.
  const friendsOf = (p: Page) => p.locator("section", { has: p.getByRole("heading", { name: /^Friends/ }) });
  await expect(friendsOf(a).locator(".person-row-name")).toHaveText([ben.name]);
  await expect(friendsOf(b).locator(".person-row-name")).toHaveText([ana.name]);
  await expect(b.getByRole("heading", { name: /Sent requests/ })).toHaveCount(0);
  await b.goto("/new");
  await b.getByRole("combobox", { name: "Add a friend" }).click();
  await expect(b.getByRole("option")).toHaveText([new RegExp(ana.name)]);

  // Removing goes both ways too.
  await b.goto("/people");
  await b.getByRole("button", { name: `Remove ${ana.name} from friends` }).click();
  await b.getByRole("dialog").getByRole("button", { name: "Remove friend" }).click();
  await expect(b.getByText(`You and ${ana.name} are no longer friends.`)).toBeVisible();
  await expect(friendsOf(a).getByText("No friends yet.")).toBeVisible();
});
