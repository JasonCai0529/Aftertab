// Who is signed in, and their profile, kept live so a rename shows up everywhere.

import { onAuthStateChanged, type User } from "firebase/auth";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { auth } from "../firebase";
import { watchProfile } from "../data/accounts";
import type { Profile } from "../lib/types";

export type Session =
  | { status: "loading" }
  | { status: "signedOut" }
  | { status: "signedIn"; user: User; profile: Profile }
  /** Signed in, but sign-up stopped before the profile was saved. */
  | { status: "needsProfile"; user: User };

const SessionContext = createContext<Session>({ status: "loading" });

export function useSession(): Session {
  return useContext(SessionContext);
}

/** For pages behind the sign-in guard, where a profile always exists. */
export function useProfile(): Profile {
  const session = useSession();
  if (session.status !== "signedIn") throw new Error("useProfile used outside a signed-in page");
  return session.profile;
}

// Sign-up creates the login a moment before the profile; don't treat that gap as an unfinished account.
let creatingAccount = false;
export function setCreatingAccount(value: boolean) {
  creatingAccount = value;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ status: "loading" });

  useEffect(() => {
    let stopProfile: (() => void) | undefined;
    const stopAuth = onAuthStateChanged(auth, (user) => {
      stopProfile?.();
      stopProfile = undefined;
      if (!user) {
        setSession({ status: "signedOut" });
        return;
      }
      setSession({ status: "loading" });
      stopProfile = watchProfile(
        user.uid,
        (profile) => {
          if (profile) setSession({ status: "signedIn", user, profile });
          else if (!creatingAccount) setSession({ status: "needsProfile", user });
        },
        () => setSession({ status: "signedOut" })
      );
    });
    return () => {
      stopAuth();
      stopProfile?.();
    };
  }, []);

  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}
