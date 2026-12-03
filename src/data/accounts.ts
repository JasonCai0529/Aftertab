// Accounts and profiles. Firestore layout:
//   usernames/{username}  { uid }                              unique username claims
//   users/{uid}           { username, displayName, createdAt }  public profile
// Access is enforced by firestore.rules, not by this file.

import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile,
  type User,
} from "firebase/auth";
import {
  collection,
  doc,
  documentId,
  endAt,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAt,
  updateDoc,
  where,
} from "firebase/firestore";
import { auth, clearLocalData, db } from "../firebase";
import { AppError } from "./errors";
import type { Profile } from "../lib/types";

export const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;

export function normalizeUsername(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/^@/, "");
}

/** Claims a username and creates the public profile for a signed-in login, atomically. */
export async function createProfile(user: User, { displayName, username }: { displayName: string; username: string }) {
  const nameRef = doc(db, "usernames", username);
  await runTransaction(db, async (tx) => {
    if ((await tx.get(nameRef)).exists()) {
      throw new AppError("That username is taken. Try another.");
    }
    tx.set(nameRef, { uid: user.uid });
    tx.set(doc(db, "users", user.uid), { username, displayName, createdAt: serverTimestamp() });
  });
  await updateProfile(user, { displayName }).catch(() => {});
}

export async function createAccount({
  displayName,
  username,
  email,
  password,
}: {
  displayName: string;
  username: string;
  email: string;
  password: string;
}) {
  if ((await getDoc(doc(db, "usernames", username))).exists()) {
    throw new AppError("That username is taken. Try another.");
  }
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  try {
    await createProfile(user, { displayName, username });
  } catch (err) {
    // Don't leave a login behind that has no profile.
    await user.delete().catch(() => {});
    throw err;
  }
  return user;
}

export function signIn(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email, password);
}

export async function signOut() {
  await firebaseSignOut(auth);
  await clearLocalData();
  // The local cache is gone, so start from a clean page.
  location.assign("/signin");
}

export function sendPasswordReset(email: string) {
  return sendPasswordResetEmail(auth, email);
}

function toProfile(uid: string, data: Record<string, unknown> | undefined): Profile | null {
  if (!data) return null;
  return { uid, username: String(data.username), displayName: String(data.displayName) };
}

export function watchProfile(uid: string, onChange: (p: Profile | null) => void, onError: (e: unknown) => void) {
  return onSnapshot(
    doc(db, "users", uid),
    (snap) => {
      // Ignore the empty cache read that can arrive before the server answers.
      if (!snap.exists() && snap.metadata.fromCache) return;
      onChange(toProfile(uid, snap.data()));
    },
    onError
  );
}

/** Live profiles for a set of people, so name changes show up on every bill. */
export function watchProfiles(uids: string[], onChange: (profiles: Profile[]) => void) {
  const chunks: string[][] = [];
  for (let i = 0; i < uids.length; i += 30) chunks.push(uids.slice(i, i + 30));
  const results = chunks.map(() => [] as Profile[]);
  const stops = chunks.map((chunk, i) =>
    onSnapshot(
      query(collection(db, "users"), where(documentId(), "in", chunk)),
      (snap) => {
        results[i] = snap.docs.flatMap((d) => toProfile(d.id, d.data()) ?? []);
        onChange(results.flat());
      },
      // Names are a nicety: fall back to the names stored on each bill.
      () => {}
    )
  );
  return () => stops.forEach((stop) => stop());
}

export async function updateDisplayName(uid: string, displayName: string) {
  await updateDoc(doc(db, "users", uid), { displayName });
  if (auth.currentUser) await updateProfile(auth.currentUser, { displayName });
}

export async function changePassword(currentPassword: string, newPassword: string) {
  const user = auth.currentUser;
  if (!user?.email) throw new AppError("Sign in again to change your password.");
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword));
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "auth/wrong-password" || code === "auth/invalid-credential") {
      throw new AppError("Your current password isn't right.");
    }
    throw err;
  }
  await updatePassword(user, newPassword);
}

/** Username prefix search for adding people to a bill. */
export async function searchUsers(text: string): Promise<Profile[]> {
  const prefix = normalizeUsername(text);
  if (!prefix) return [];
  const snap = await getDocs(
    query(collection(db, "users"), orderBy("username"), startAt(prefix), endAt(prefix + ""), limit(8))
  );
  return snap.docs.flatMap((d) => toProfile(d.id, d.data()) ?? []);
}
