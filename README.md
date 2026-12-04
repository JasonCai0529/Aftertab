# Aftertab

Split shared expenses with friends and see at a glance who has paid.

Add a bill once (dinner, rent, a road-trip gas fill-up), choose who's in on it, and split it evenly or by custom amounts. Everyone on the bill sees their share, marks it paid when they've settled up, and the bill fills in live for the whole group.

## Features

- **Even or custom splits.** Money is handled in integer cents, so $10.00 split three ways is $3.34 / $3.33 / $3.33, never $9.99.
- **Live updates.** When someone pays, everyone looking at the bill sees it immediately.
- **Overview** of what you owe, what you're owed, and your share of spending by category.
- **Friends.** Find people by username and send them a friend request. Once they accept, you're on each other's friends lists, and you can only split bills with friends. Requests waiting for you show up on the People page, with a count in the menu; you can accept, decline, or cancel ones you sent. When adding a bill, pick people from a dropdown of your friends in alphabetical order, or type to filter it. Removing a friend takes you off each other's lists; bills you already share are unaffected.
- **Tags** group bills, like "Hawaii trip" or "Chicago day tour". Each tag has a page with everything spent under it, your share, what's still owed, and a category breakdown.
- **People.** Your balance with each person, the bills open between you, and **Settle up** to clear them all in one step.
- **Fix mistakes.** Undo a payment marked by accident; edit a bill's title, category or date.
- **Search** bills by title, person, category, tag, amount (`$12.50`, `>50`, `20-40`) or date (`march`, `2026`). `@name` and `#tag` narrow it to people or tags, and quotes keep a phrase together. Accents and case don't matter, and each result shows why it matched. Filter by status (to pay, waiting on others, done) and by who added the bill (you or others).
- **Settings:** change your display name (it updates on every bill), password, and light/dark theme.
- **Works offline.** Bills are cached on the device; changes made offline sync when you reconnect.
- **Server-enforced security.** Firestore rules let people read only bills they're on, only allow new bills among the creator's friends, only let someone onto your friends list by accepting their request, check that shares add up to the total, let you mark or undo only your own share (the person who added the bill can do it for anyone), and never allow amounts or people to change after the fact.

## Tech

React, TypeScript and Vite, on Firebase Authentication, Cloud Firestore and Firebase Hosting.

```
src/
  main.tsx, App.tsx       startup and routes
  config.ts               app name, categories, limits
  firebase.ts             Firebase setup (emulators in development)
  lib/                    pure logic: money, bills, balances, tags, people, search (unit-tested)
  data/                   every Firebase read and write
  state/                  session, live bills, friends, toasts
  components/, pages/     the UI
firestore.rules           security rules
tests/unit                logic tests (Vitest)
tests/rules               security rule tests, run against the Firestore emulator
tests/e2e                 browser tests (Playwright) with several users at once
```

## Running locally

Requires Node 20+ and Java 11+ (for the Firebase emulators).

```bash
npm install
npm run dev
```

This starts local Auth and Firestore emulators plus the app at http://localhost:5173. Nothing touches a real Firebase project, and any made-up email works for sign-up. To try splitting, create a second account in a private window.

Test accounts and bills are saved to `.emulator-data/` when you stop the server with **Ctrl+C**, and loaded the next time. `npm run dev:fresh` starts empty. You can inspect the data at http://127.0.0.1:4000.

## Checks

```bash
npm test             # unit tests
npm run test:rules   # security rules against the emulator
npm run test:e2e     # full browser test (uses your installed Chrome)
npm run check        # lint + typecheck + unit + rules
```

GitHub Actions runs all of these on every push and pull request.

## Deploying

1. Create a Firebase project and add a web app.
2. In the console, enable **Authentication → Email/Password** and create a **Firestore** database.
3. Point this folder at your project: `npx firebase use --add`.
4. `npm run deploy` builds the app and deploys hosting and the Firestore rules.

On Firebase Hosting the app finds its configuration automatically. To host it elsewhere, copy `.env.example` to `.env` and fill it in.
