// Friends and friend requests. Firestore layout:
//   friends/{uid}                 { ids: { [friendUid]: { username, name, addedAt } }, acceptedFrom? }
//   friendRequests/{from}_{to}    { from, to, fromName, fromUsername, toName, toUsername, createdAt }
//
// Friendship goes both ways. You send someone a request; when they accept, each of you
// goes on the other's list in one write, and the request is deleted. Removing a friend
// takes you off each other's lists. You can only add bills with people on your list:
// firestore.rules checks that when a bill is created, and only lets someone onto a list
// by accepting a request from its owner.

import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "../firebase";
import { settle } from "./bills";
import type { Person } from "../lib/types";

const friendsDoc = (uid: string) => doc(db, "friends", uid);
const requestId = (from: string, to: string) => `${from}_${to}`;
const requestDoc = (from: string, to: string) => doc(db, "friendRequests", requestId(from, to));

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

export interface FriendRequest {
  id: string;
  from: Person;
  to: Person;
  createdAt: Date | null;
}

export interface RequestsSnapshot {
  /** Sent to you, waiting for your answer. Newest first. */
  incoming: FriendRequest[];
  /** Sent by you, waiting for theirs. Newest first. */
  outgoing: FriendRequest[];
}

function toRequest(id: string, d: Record<string, unknown>): FriendRequest {
  const at = d.createdAt as { toDate?: () => Date } | null | undefined;
  return {
    id,
    from: { uid: String(d.from), username: String(d.fromUsername ?? ""), displayName: String(d.fromName ?? "") },
    to: { uid: String(d.to), username: String(d.toUsername ?? ""), displayName: String(d.toName ?? "") },
    createdAt: at?.toDate?.() ?? null,
  };
}

const newestFirst = (a: FriendRequest, b: FriendRequest) =>
  (b.createdAt?.getTime() ?? Infinity) - (a.createdAt?.getTime() ?? Infinity);

/** Live requests to and from you. Reports once both directions have loaded. */
export function watchRequests(uid: string, onChange: (s: RequestsSnapshot) => void, onError: (e: unknown) => void) {
  let incoming: FriendRequest[] | null = null;
  let outgoing: FriendRequest[] | null = null;
  const report = () => {
    if (incoming && outgoing) onChange({ incoming, outgoing });
  };
  const listen = (field: "to" | "from", set: (list: FriendRequest[]) => void) =>
    onSnapshot(
      query(collection(db, "friendRequests"), where(field, "==", uid)),
      (snap) => {
        set(snap.docs.map((d) => toRequest(d.id, d.data())).sort(newestFirst));
        report();
      },
      onError
    );
  const stopIn = listen("to", (list) => (incoming = list));
  const stopOut = listen("from", (list) => (outgoing = list));
  return () => {
    stopIn();
    stopOut();
  };
}

export function sendFriendRequest(me: Person, to: Person, onLateError: (e: unknown) => void) {
  return settle(
    setDoc(requestDoc(me.uid, to.uid), {
      from: me.uid,
      to: to.uid,
      fromName: me.displayName,
      fromUsername: me.username,
      toName: to.displayName,
      toUsername: to.username,
      createdAt: serverTimestamp(),
    }),
    onLateError
  );
}

/**
 * Accepts `request` (sent to `me`): each of you goes on the other's list, and the request
 * is deleted. `alsoSent` says you'd sent them a request too, which is tidied up as well.
 */
export function acceptFriendRequest(
  me: Person,
  request: FriendRequest,
  alsoSent: boolean,
  onLateError: (e: unknown) => void
) {
  const them = request.from;
  const entry = (p: Person) => ({ username: p.username, name: p.displayName, addedAt: serverTimestamp() });
  const batch = writeBatch(db);
  batch.set(friendsDoc(me.uid), { ids: { [them.uid]: entry(them) }, acceptedFrom: them.uid }, { merge: true });
  batch.set(friendsDoc(them.uid), { ids: { [me.uid]: entry(me) } }, { merge: true });
  batch.delete(requestDoc(them.uid, me.uid));
  if (alsoSent) batch.delete(requestDoc(me.uid, them.uid));
  return settle(batch.commit(), onLateError);
}

/** Declining a request to you, or cancelling one you sent. */
export function deleteFriendRequest(request: FriendRequest, onLateError: (e: unknown) => void) {
  return settle(deleteDoc(requestDoc(request.from.uid, request.to.uid)), onLateError);
}

/** Takes you off each other's lists. */
export function removeFriend(me: string, friendUid: string, onLateError: (e: unknown) => void) {
  const batch = writeBatch(db);
  batch.set(friendsDoc(me), { ids: { [friendUid]: deleteField() } }, { merge: true });
  batch.set(friendsDoc(friendUid), { ids: { [me]: deleteField() } }, { merge: true });
  return settle(batch.commit(), onLateError);
}
