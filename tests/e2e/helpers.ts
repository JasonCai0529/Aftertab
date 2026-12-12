// Shared steps for the end-to-end tests: each person signs up in their own browser window.

import { expect, type Browser, type Page } from "@playwright/test";

const run = Date.now().toString(36).slice(-5);
let signUps = 0;

export interface User {
  name: string;
  username: string;
  page: Page;
}

export async function signUp(browser: Browser, name: string): Promise<User> {
  const page = await (await browser.newContext()).newPage();
  // Unique across tests in a run, since several tests sign up a "Maya". At most 20 characters.
  const username = `${name.toLowerCase()}_${run}${++signUps}`;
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
export async function sendRequest(from: User, to: User) {
  await from.page.goto("/people");
  await from.page.getByRole("combobox", { name: "Find people by username" }).fill(to.username);
  await from.page.getByRole("option", { name: new RegExp(to.username) }).click();
  await expect(from.page.getByText(`Friend request sent to ${to.name}.`)).toBeVisible();
}

/** `a` sends `b` a friend request, and `b` accepts it. */
export async function befriend(a: User, b: User) {
  await sendRequest(a, b);
  await b.page.goto("/people");
  await b.page.getByRole("button", { name: `Accept ${a.name}'s friend request` }).click();
  await expect(b.page.getByText(`You and ${a.name} are now friends.`)).toBeVisible();
}

/** On the new-bill form: pick a friend from the dropdown. */
export async function addPerson(page: Page, who: User) {
  await page.getByRole("combobox", { name: "Add a friend" }).fill(who.name);
  await page.getByRole("option", { name: new RegExp(who.username) }).click();
}
