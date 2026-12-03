// Every bill the signed-in person is on, kept live, with everyone's current display name.

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { watchBills } from "../data/bills";
import { watchProfiles } from "../data/accounts";
import { describeError } from "../data/errors";
import { useProfile } from "./session";
import { useToast } from "./toasts";
import type { Bill, Profile } from "../lib/types";

interface BillsState {
  bills: Bill[];
  loaded: boolean;
  /** Showing what's cached on this device; the server hasn't confirmed it yet. */
  fromCache: boolean;
}

const BillsContext = createContext<BillsState>({ bills: [], loaded: false, fromCache: true });

export function useBills(): BillsState {
  return useContext(BillsContext);
}

export function BillsProvider({ children }: { children: ReactNode }) {
  const { uid } = useProfile();
  const toast = useToast();
  const [raw, setRaw] = useState<{ bills: Bill[]; loaded: boolean; fromCache: boolean }>({
    bills: [],
    loaded: false,
    fromCache: true,
  });
  const [profiles, setProfiles] = useState<Map<string, Profile>>(new Map());

  useEffect(
    () =>
      watchBills(
        uid,
        ({ bills, fromCache }) => {
          // An empty list straight from an empty cache isn't an answer yet; wait for the server.
          if (fromCache && bills.length === 0 && navigator.onLine) return;
          setRaw({ bills, loaded: true, fromCache });
        },
        (err) => toast(describeError(err), { tone: "error" })
      ),
    [uid, toast]
  );

  // Watch the profiles of everyone we share a bill with. Keyed by the sorted id list so we
  // only resubscribe when the set of people changes, not on every payment.
  const peopleKey = useMemo(() => {
    const ids = new Set<string>();
    for (const b of raw.bills) for (const id of b.participantIds) ids.add(id);
    return [...ids].sort().join(",");
  }, [raw.bills]);

  useEffect(() => {
    if (!peopleKey) return;
    return watchProfiles(peopleKey.split(","), (list) => setProfiles(new Map(list.map((p) => [p.uid, p]))));
  }, [peopleKey]);

  const value = useMemo<BillsState>(() => {
    const bills = raw.bills.map((bill) => {
      const shares = { ...bill.shares };
      for (const [id, share] of Object.entries(shares)) {
        const p = profiles.get(id);
        if (p && p.displayName !== share.name) shares[id] = { ...share, name: p.displayName };
      }
      return {
        ...bill,
        shares,
        createdByName: profiles.get(bill.createdBy)?.displayName ?? bill.createdByName,
      };
    });
    return { bills, loaded: raw.loaded, fromCache: raw.fromCache };
  }, [raw, profiles]);

  return <BillsContext.Provider value={value}>{children}</BillsContext.Provider>;
}
