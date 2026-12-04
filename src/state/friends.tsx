// The signed-in person's friends, kept live and in alphabetical order, with current names.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { addFriend, removeFriend, watchFriends } from "../data/friends";
import { watchProfiles } from "../data/accounts";
import { describeError } from "../data/errors";
import { sortByName } from "../lib/people";
import { useProfile } from "./session";
import { useToast } from "./toasts";
import type { Person, Profile } from "../lib/types";

interface FriendsState {
  /** Alphabetical by name. */
  friends: Person[];
  loaded: boolean;
  isFriend: (uid: string) => boolean;
  add: (person: Person) => Promise<void>;
  remove: (uid: string) => Promise<void>;
}

const FriendsContext = createContext<FriendsState | null>(null);

export function useFriends(): FriendsState {
  const value = useContext(FriendsContext);
  if (!value) throw new Error("useFriends needs a FriendsProvider");
  return value;
}

export function FriendsProvider({ children }: { children: ReactNode }) {
  const { uid } = useProfile();
  const toast = useToast();
  const [raw, setRaw] = useState<{ friends: Person[]; loaded: boolean }>({ friends: [], loaded: false });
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

  // Keep names current, as on bills. Only resubscribe when the set of friends changes.
  const idsKey = useMemo(() => raw.friends.map((f) => f.uid).sort().join(","), [raw.friends]);
  useEffect(() => {
    if (!idsKey) return;
    return watchProfiles(idsKey.split(","), (list) => setProfiles(new Map(list.map((p) => [p.uid, p]))));
  }, [idsKey]);

  const lateError = useCallback((err: unknown) => toast(describeError(err), { tone: "error" }), [toast]);
  const add = useCallback((person: Person) => addFriend(uid, person, lateError), [uid, lateError]);
  const remove = useCallback((friendUid: string) => removeFriend(uid, friendUid, lateError), [uid, lateError]);

  const value = useMemo<FriendsState>(() => {
    const friends = sortByName(
      raw.friends.map((f) => {
        const p = profiles.get(f.uid);
        return p ? { uid: f.uid, username: p.username, displayName: p.displayName } : f;
      })
    );
    const ids = new Set(friends.map((f) => f.uid));
    return { friends, loaded: raw.loaded, isFriend: (id) => ids.has(id), add, remove };
  }, [raw, profiles, add, remove]);

  return <FriendsContext.Provider value={value}>{children}</FriendsContext.Provider>;
}
