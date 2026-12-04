// The signed-in person's friends, kept live and in alphabetical order, with current names,
// plus friend requests to and from them.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  acceptFriendRequest,
  deleteFriendRequest,
  removeFriend,
  sendFriendRequest,
  watchFriends,
  watchRequests,
  type FriendRequest,
} from "../data/friends";
import { watchProfiles } from "../data/accounts";
import { describeError } from "../data/errors";
import { sortByName } from "../lib/people";
import { useProfile } from "./session";
import { useToast } from "./toasts";
import type { Person, Profile } from "../lib/types";

/** Where you stand with someone. */
export type FriendStatus = "friend" | "sent" | "received" | "none";

interface FriendsState {
  /** Alphabetical by name. */
  friends: Person[];
  loaded: boolean;
  /** Requests waiting for your answer, newest first. */
  incoming: FriendRequest[];
  /** Requests you sent that haven't been answered, newest first. */
  outgoing: FriendRequest[];
  isFriend: (uid: string) => boolean;
  statusOf: (uid: string) => FriendStatus;
  /** Sends a request, or accepts theirs if they already sent you one. */
  request: (person: Person) => Promise<void>;
  accept: (request: FriendRequest) => Promise<void>;
  /** Declines a request to you, or cancels one you sent. */
  withdraw: (request: FriendRequest) => Promise<void>;
  remove: (uid: string) => Promise<void>;
}

const FriendsContext = createContext<FriendsState | null>(null);

export function useFriends(): FriendsState {
  const value = useContext(FriendsContext);
  if (!value) throw new Error("useFriends needs a FriendsProvider");
  return value;
}

export function FriendsProvider({ children }: { children: ReactNode }) {
  const me = useProfile();
  const { uid } = me;
  const toast = useToast();
  const [raw, setRaw] = useState<{ friends: Person[]; loaded: boolean }>({ friends: [], loaded: false });
  const [requests, setRequests] = useState<{ incoming: FriendRequest[]; outgoing: FriendRequest[] }>({
    incoming: [],
    outgoing: [],
  });
  const [profiles, setProfiles] = useState<Map<string, Profile>>(new Map());

  useEffect(
    () =>
      watchFriends(
        uid,
        ({ friends, fromCache }) => {
          // An empty list straight from an empty cache isn't an answer yet; wait for the server.
          if (fromCache && friends.length === 0 && navigator.onLine) return;
          setRaw({ friends, loaded: true });
        },
        (err) => toast(describeError(err), { tone: "error" })
      ),
    [uid, toast]
  );

  useEffect(() => watchRequests(uid, setRequests, (err) => toast(describeError(err), { tone: "error" })), [uid, toast]);

  // Keep names current, as on bills. Only resubscribe when the set of friends changes.
  const idsKey = useMemo(
    () =>
      raw.friends
        .map((f) => f.uid)
        .sort()
        .join(","),
    [raw.friends]
  );
  useEffect(() => {
    if (!idsKey) return;
    return watchProfiles(idsKey.split(","), (list) => setProfiles(new Map(list.map((p) => [p.uid, p]))));
  }, [idsKey]);

  const lateError = useCallback((err: unknown) => toast(describeError(err), { tone: "error" }), [toast]);
  const self = useMemo<Person>(
    () => ({ uid, username: me.username, displayName: me.displayName }),
    [uid, me.username, me.displayName]
  );

  const accept = useCallback(
    (r: FriendRequest) =>
      acceptFriendRequest(
        self,
        r,
        requests.outgoing.some((o) => o.to.uid === r.from.uid),
        lateError
      ),
    [self, requests.outgoing, lateError]
  );
  const request = useCallback(
    (person: Person) => {
      const theirs = requests.incoming.find((r) => r.from.uid === person.uid);
      return theirs ? accept(theirs) : sendFriendRequest(self, person, lateError);
    },
    [requests.incoming, accept, self, lateError]
  );
  const withdraw = useCallback((r: FriendRequest) => deleteFriendRequest(r, lateError), [lateError]);
  const remove = useCallback((friendUid: string) => removeFriend(uid, friendUid, lateError), [uid, lateError]);

  const value = useMemo<FriendsState>(() => {
    const friends = sortByName(
      raw.friends.map((f) => {
        const p = profiles.get(f.uid);
        return p ? { uid: f.uid, username: p.username, displayName: p.displayName } : f;
      })
    );
    const ids = new Set(friends.map((f) => f.uid));
    const sentTo = new Set(requests.outgoing.map((r) => r.to.uid));
    const from = new Set(requests.incoming.map((r) => r.from.uid));
    // Hide requests that are already settled, e.g. in the moment between accepting and
    // the request disappearing.
    const incoming = requests.incoming.filter((r) => !ids.has(r.from.uid));
    const outgoing = requests.outgoing.filter((r) => !ids.has(r.to.uid));
    return {
      friends,
      loaded: raw.loaded,
      incoming,
      outgoing,
      isFriend: (id) => ids.has(id),
      statusOf: (id) => (ids.has(id) ? "friend" : from.has(id) ? "received" : sentTo.has(id) ? "sent" : "none"),
      request,
      accept,
      withdraw,
      remove,
    };
  }, [raw, profiles, requests, request, accept, withdraw, remove]);

  return <FriendsContext.Provider value={value}>{children}</FriendsContext.Provider>;
}
