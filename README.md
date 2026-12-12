# Aftertab

Split shared expenses with friends and see at a glance who has paid.

Add a bill once (dinner, rent, a road-trip gas fill-up), choose who's in on it, and split it evenly, by item or by custom amounts. Everyone on the bill sees their share, marks it paid when they've settled up, and the bill fills in live for the whole group.

## Live app

The app is hosted on Vercel at **[aftertab.vercel.app](https://aftertab.vercel.app)**. It's deployed from `main` and runs against the `aftertab-app` Firebase project.

## Features

- **Even, by-item or custom splits.** Money is handled in integer cents, so $10.00 split three ways is $3.34 / $3.33 / $3.33, never $9.99.
- **Four ways to add a bill.** Type it in, as always, or start from something you already have:
  - **Scan a receipt.** A photo, screenshot or PDF is read by Claude, which fills in the place, total, date and category, and lists the items. Tap who had what, and tax and tip are shared in proportion. Anything you typed while it was reading is kept, and Undo puts the form back.
  - **Import from your bank.** Open the CSV, OFX or QFX file your bank lets you download (or a screenshot or PDF of a statement), tick the shared payments, and add them one after another, with "Same people as last time" for each next one. Bank files are read in the browser and never leave the device. Payments you've already added are marked.
  - **After Apple Pay.** An iPhone Shortcuts automation asks, right after you pay by tapping, whether to split it, and opens the form with the place and amount filled in. The **After Apple Pay** page walks through the setup.
  - **From a link.** `/new?title=…&amount=…&date=…&category=…` opens the form filled in, for any app that can open a link.

  Whatever fills in a field is highlighted to check, and nothing is added until you press **Add bill**. You can also drop a file anywhere on the form.
- **Live updates.** When someone pays, everyone looking at the bill sees it immediately.
- **Overview** of what you owe, what you're owed, and your share of spending by category.
- **Friends.** Find people by username and send them a friend request. Once they accept, you're on each other's friends lists, and you can only split bills with friends. Requests waiting for you show up on the People page, with a count in the menu; you can accept, decline, or cancel ones you sent. When adding a bill, pick people from a dropdown of your friends in alphabetical order, or type to filter it. Removing a friend takes you off each other's lists; bills you already share are unaffected.
- **Tags** group bills, like "Hawaii trip" or "Chicago day tour". Each tag has a page with everything spent under it, your share, what's still owed, and a category breakdown.
- **People.** Your balance with each person, the bills open between you, and **Settle up** to clear them all in one step.
- **Fix mistakes.** Undo a payment marked by accident; edit a bill's title, category or date.
- **Search** bills by title, person, category, tag, amount (`$12.50`, `>50`, `20-40`) or date (`march`, `2026`). `@name` and `#tag` narrow it to people or tags, and quotes keep a phrase together. Accents and case don't matter, and each result shows why it matched. Filter by status (to pay, waiting on others, done) and by who added the bill (you or others).
- **Settings:** change your display name (it updates on every bill), password, and light/dark theme.
- **Works offline.** Bills are cached on the device; changes made offline sync when you reconnect.
- **Server-enforced security.** Firestore rules let people read only bills they're on, only allow new bills among the creator's friends, only let someone onto your friends list by accepting their request, check that shares add up to the total, let you mark or undo only your own share (the person who added the bill can do it for anyone), and never allow amounts or people to change after the fact. Receipt scanning only works for signed-in people, up to 30 scans a day each, counted under the same rules.

## Tech

React, TypeScript and Vite, on Firebase Authentication and Cloud Firestore, hosted on Vercel. Receipts are read by Claude (Anthropic's API) from a Vercel function.

```
src/
  main.tsx, App.tsx       startup and routes
  config.ts               app name, categories, limits
  firebase.ts             Firebase setup (live project; emulators in tests)
  lib/                    pure logic: money, bills, balances, tags, people, search (unit-tested)
  lib/import/             reading bank files, amounts, dates and links; splitting by item
  data/                   every Firebase read and write, and the call to the scanner
  state/                  session, live bills, friends, toasts
  components/, pages/     the UI
api/scan.ts               receipt scanning: checks the sign-in and daily limit, then asks Claude
firestore.rules           security rules
tests/unit                logic tests (Vitest)
tests/api                 the scanning function, with Claude stood in for
tests/rules               security rule tests, run against the Firestore emulator
tests/e2e                 browser tests (Playwright) with several users at once
```

## Running locally

Requires Node 20+. Copy `.env.example` to `.env.local` and fill in the web config of the `aftertab-app` Firebase project (`npx firebase apps:sdkconfig WEB`).

```bash
npm install
npm run dev
```

This opens the app at http://localhost:5173, connected to the **live** `aftertab-app` Auth and Firestore: accounts and bills you create are real and visible in the deployed app.

Receipt scanning needs an Anthropic API key. Add `ANTHROPIC_API_KEY=…` to `.env.local` to use it locally, and set the same variable in the Vercel project's settings for the live app. Without one, everything else works and scanning says it isn't set up. Bank files, links and the Apple Pay automation don't need it.

After changing `firestore.rules`, deploy them with `npx firebase deploy --only firestore:rules`.

The rules and browser tests still run against throwaway local emulators (Java 11+ required) and never touch live data.

## Checks

```bash
npm test             # unit tests
npm run test:rules   # security rules against the emulator
npm run test:e2e     # full browser tests (uses your installed Chrome; never calls Claude)
npm run check        # lint + typecheck + unit + rules
```

GitHub Actions runs all of these on every push and pull request.
