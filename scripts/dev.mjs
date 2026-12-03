// `npm run dev`: starts the Auth and Firestore emulators, then the Vite dev server.
// Emulator data is saved to .emulator-data/ when you press Ctrl+C and loaded next time,
// so test accounts and bills survive restarts. `npm run dev:fresh` starts empty.

import { existsSync } from "node:fs";
import { spawn } from "node:child_process";

const DATA_DIR = ".emulator-data";
const fresh = process.argv.includes("--fresh");

const args = ["firebase", "emulators:start", "--only", "auth,firestore", "--project", "demo-aftertab"];
args.push("--export-on-exit", DATA_DIR);
if (!fresh && existsSync(`${DATA_DIR}/firebase-export-metadata.json`)) args.push("--import", DATA_DIR);

// Own process group: Ctrl+C in the terminal must not reach the Java emulators directly,
// or they die before the Firebase CLI can save their data. We forward it ourselves.
const emulators = spawn("npx", args, { stdio: "inherit", detached: true });
let vite;

async function ready(url) {
  for (;;) {
    if (emulators.exitCode !== null) process.exit(emulators.exitCode);
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}

await Promise.all([ready("http://127.0.0.1:9099/"), ready("http://127.0.0.1:8080/")]);
vite = spawn("npx", ["vite", "--open"], { stdio: "inherit" });

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  console.log("\nSaving emulator data to .emulator-data/ …");
  vite?.kill("SIGINT");
  // The CLI exports, then stops the emulators.
  try {
    process.kill(-emulators.pid, "SIGINT");
  } catch {
    /* already gone */
  }
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
emulators.on("exit", (code) => {
  vite?.kill("SIGINT");
  process.exit(stopping ? 0 : (code ?? 1));
});
