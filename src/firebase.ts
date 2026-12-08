// Firebase setup. Three ways to get a config, in order:
//   1. Tests (VITE_USE_EMULATORS=true): a demo project wired to the local emulators.
//   2. VITE_FIREBASE_* environment variables (see .env.example), e.g. `npm run dev` against aftertab-app.
//   3. On Firebase Hosting: /__/firebase/init.json, which Hosting serves for its own project.

import { initializeApp, type FirebaseOptions } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import {
  clearIndexedDbPersistence,
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  terminate,
  type Firestore,
} from "firebase/firestore";

export const USING_EMULATORS = import.meta.env.VITE_USE_EMULATORS === "true";

const DEMO_CONFIG: FirebaseOptions = {
  apiKey: "demo-api-key",
  authDomain: "demo-aftertab.firebaseapp.com",
  projectId: "demo-aftertab",
  appId: "demo-app",
};

async function loadConfig(): Promise<FirebaseOptions> {
  if (USING_EMULATORS) return DEMO_CONFIG;
  const env = import.meta.env;
  if (env.VITE_FIREBASE_API_KEY) {
    return {
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      appId: env.VITE_FIREBASE_APP_ID,
    };
  }
  const res = await fetch("/__/firebase/init.json");
  if (!res.ok) throw new Error("No Firebase configuration found. See .env.example.");
  return res.json();
}

export let auth: Auth;
export let db: Firestore;

/** Call once before rendering. */
export async function initFirebase(): Promise<void> {
  const app = initializeApp(await loadConfig());
  auth = getAuth(app);
  // Keeps bills on the device, so the app opens instantly and works offline.
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  if (USING_EMULATORS) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
  }
}

/** Removes cached bills from this device (on sign-out, so the next person can't see them). */
export async function clearLocalData(): Promise<void> {
  await terminate(db);
  await clearIndexedDbPersistence(db).catch(() => {});
}
