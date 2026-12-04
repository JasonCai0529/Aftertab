// Your friends list. Firestore layout:
//   friends/{uid}  { ids: { [friendUid]: { username, name, addedAt } } }
// Only you can read or change your own list. You can only add bills with people on it:
// firestore.rules checks that when a bill is created.
//
// The list is one-way, like a contacts list: adding someone doesn't add you to theirs.

import { deleteField, doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../firebase";
import { settle } from "./bills";
import type { Person } from "../lib/types";

const friendsDoc = (uid: string) => doc(db, "friends", uid);

export interface FriendsSnapshot {
  friends: Person[];
  fromCache: boolean;
}

/** Live friends list. Names are as saved when added; see state/friends for live names. */
export function watchFriends(uid: string, onChange: (s: FriendsSnapshot) => void, onError: (e: unknown) => void) {
  return onSnapshot(
    friendsDoc(uid),
    // Without metadata changes, the server confirming "no list yet" after the cache said
    // the same wouldn't be reported, and the list would never finish loading.
    { includeMetadataChanges: true },
    (snap) => {
      const ids = (snap.data()?.ids ?? {}) as Record<string, { username?: unknown; name?: unknown }>;
      onChange({
        friends: Object.entries(ids).map(([id, f]) => ({
          uid: id,
          username: String(f?.username ?? ""),
          displayName: String(f?.name ?? f?.username ?? "Unknown"),
        })),
        fromCache: snap.metadata.fromCache,
      });
    },
    onError
  );
}

export function addFriend(me: string, friend: Person, onLateError: (e: unknown) => void) {
  return settle(
    setDoc(
      friendsDoc(me),
      { ids: { [friend.uid]: { username: friend.username, name: friend.displayName, addedAt: serverTimestamp() } } },
      { merge: true }
    ),
    onLateError
  );
}

export function removeFriend(me: string, friendUid: string, onLateError: (e: unknown) => void) {
  return settle(updateDoc(friendsDoc(me), { [`ids.${friendUid}`]: deleteField() }), onLateError);
}
