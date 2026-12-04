// Reading and writing bills. The bill shape is described in lib/types.ts;
// firestore.rules decides who may do what.

import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  query,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
  type Timestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import type { CategoryId } from "../config";
import type { Bill, Profile } from "../lib/types";

const bills = () => collection(db, "bills");

function toDate(value: unknown): Date | null {
  return value && typeof (value as Timestamp).toDate === "function" ? (value as Timestamp).toDate() : null;
}

function toBill(snap: QueryDocumentSnapshot<DocumentData>): Bill {
  const data = snap.data({ serverTimestamps: "estimate" });
  const paid: Record<string, Date | null> = {};
  for (const [uid, at] of Object.entries(data.paid ?? {})) paid[uid] = toDate(at);
  return {
    ...(data as Omit<Bill, "id" | "paid" | "createdAt" | "updatedAt">),
    id: snap.id,
    paid,
    tags: Array.isArray(data.tags) ? data.tags.filter((t: unknown) => typeof t === "string") : [],
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export interface BillsSnapshot {
  bills: Bill[];
  /** True while showing what's cached on this device, before the server has answered. */
  fromCache: boolean;
  hasPendingWrites: boolean;
}

/** Live list of every bill the user is part of. Returns an unsubscribe function. */
export function watchBills(uid: string, onChange: (s: BillsSnapshot) => void, onError: (e: unknown) => void) {
  return onSnapshot(
    query(bills(), where("participantIds", "array-contains", uid)),
    { includeMetadataChanges: true },
    (snap) =>
      onChange({
        bills: snap.docs.map(toBill),
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      }),
    onError
  );
}

/**
 * Firestore applies writes locally right away and syncs them later. When we're offline,
 * waiting for the server would leave the UI hanging, so in that case report success now
 * and surface any later rejection through `onLateError`.
 */
export function settle(write: Promise<unknown>, onLateError: (e: unknown) => void): Promise<void> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    write.catch(onLateError);
    return Promise.resolve();
  }
  return write.then(() => {});
}

export interface NewBill {
  title: string;
  category: CategoryId;
  date: string;
  tags: string[];
}

/** Shares come creator first. Returns the new bill's id. */
export async function createBill(
  bill: NewBill,
  shares: { uid: string; username: string; displayName: string; amountCents: number }[],
  me: Profile,
  onLateError: (e: unknown) => void
): Promise<string> {
  const ref = doc(bills());
  await settle(
    setDoc(ref, {
      title: bill.title,
      category: bill.category,
      date: bill.date,
      tags: bill.tags,
      totalCents: shares.reduce((sum, s) => sum + s.amountCents, 0),
      createdBy: me.uid,
      createdByName: me.displayName,
      participantIds: shares.map((s) => s.uid),
      shares: Object.fromEntries(
        shares.map((s) => [s.uid, { name: s.displayName, username: s.username, amountCents: s.amountCents }])
      ),
      // The person who adds the bill already covered their own share.
      paid: { [me.uid]: serverTimestamp() },
      createdAt: serverTimestamp(),
    }),
    onLateError
  );
  return ref.id;
}

export function updateBillDetails(billId: string, details: NewBill, onLateError: (e: unknown) => void) {
  return settle(
    updateDoc(doc(bills(), billId), { ...details, updatedAt: serverTimestamp() }),
    onLateError
  );
}

export function markPaid(billId: string, uid: string, onLateError: (e: unknown) => void) {
  return settle(updateDoc(doc(bills(), billId), { [`paid.${uid}`]: serverTimestamp() }), onLateError);
}

export function markUnpaid(billId: string, uid: string, onLateError: (e: unknown) => void) {
  return settle(updateDoc(doc(bills(), billId), { [`paid.${uid}`]: deleteField() }), onLateError);
}

/** Marks several shares paid at once: all succeed or none do. */
export function markManyPaid(
  payments: { billId: string; payer: string }[],
  onLateError: (e: unknown) => void
) {
  const batch = writeBatch(db);
  for (const p of payments) {
    batch.update(doc(bills(), p.billId), { [`paid.${p.payer}`]: serverTimestamp() });
  }
  return settle(batch.commit(), onLateError);
}

export function deleteBill(billId: string, onLateError: (e: unknown) => void) {
  return settle(deleteDoc(doc(bills(), billId)), onLateError);
}
