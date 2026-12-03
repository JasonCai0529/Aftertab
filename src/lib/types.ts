import type { CategoryId } from "../config";

export interface Profile {
  uid: string;
  username: string;
  displayName: string;
}

export interface Share {
  name: string;
  username: string;
  amountCents: number;
}

/**
 * A bill as stored in Firestore `bills/{id}`, with timestamps turned into Dates.
 * `paid` maps uid -> when they paid. A key with a null value is a payment that
 * hasn't reached the server yet: it still counts as paid.
 */
export interface Bill {
  id: string;
  title: string;
  category: CategoryId;
  date: string; // YYYY-MM-DD, the day of the expense in the creator's time zone
  totalCents: number;
  createdBy: string;
  createdByName: string;
  participantIds: string[];
  shares: Record<string, Share>;
  paid: Record<string, Date | null>;
  createdAt: Date | null;
  updatedAt?: Date | null;
}

/** Someone being added to a new bill. */
export interface Person {
  uid: string;
  username: string;
  displayName: string;
}
