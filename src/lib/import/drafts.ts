// Bills waiting to be added. Importing from a bank turns each chosen transaction into a
// draft; the new-bill form then works through them one at a time. Kept in sessionStorage,
// so a refresh doesn't lose the place, but nothing outlives the tab.

import type { CategoryId } from "../../config";
import type { Person } from "../types";
import type { ColumnMap, Transaction } from "./statement";

export interface Draft {
  title: string;
  totalCents: number | null;
  date: string | null;
  category: CategoryId | null;
  /** The statement's wording, shown so people recognize the payment. */
  description?: string;
  /** A receipt's lines, for splitting by item. */
  items?: { name: string; amountCents: number }[];
}

export interface DraftQueue {
  drafts: Draft[];
  /** How many there were to begin with. */
  total: number;
  /** Who was on the last bill added from this queue, to offer again. */
  lastPeople?: Person[];
}

const QUEUE_KEY = "aftertab:drafts";

function storage(): Storage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null; // storage blocked by the browser
  }
}

export function loadQueue(): DraftQueue | null {
  try {
    const raw = storage()?.getItem(QUEUE_KEY);
    const queue = raw ? (JSON.parse(raw) as DraftQueue) : null;
    return queue && Array.isArray(queue.drafts) && queue.drafts.length ? queue : null;
  } catch {
    return null;
  }
}

export function saveQueue(queue: DraftQueue | null): void {
  const s = storage();
  if (!s) return;
  if (queue && queue.drafts.length) s.setItem(QUEUE_KEY, JSON.stringify(queue));
  else s.removeItem(QUEUE_KEY);
}

/** Drops the draft at the front. Returns what's left, or null when that was the last one. */
export function advanceQueue(lastPeople?: Person[]): DraftQueue | null {
  const queue = loadQueue();
  if (!queue) return null;
  const next = { ...queue, drafts: queue.drafts.slice(1), lastPeople: lastPeople ?? queue.lastPeople };
  saveQueue(next);
  return next.drafts.length ? next : null;
}

// A file dropped on one page and handled by another (say, a bank export dropped on the
// new-bill form). Files can't go in sessionStorage, and only need to survive one navigation.
let handedOff: File | null = null;

export function handOffFile(file: File): void {
  handedOff = file;
}

export function takeHandedOffFile(): File | null {
  const file = handedOff;
  handedOff = null;
  return file;
}

// The file being imported, so coming back to the import page (after adding some of its
// bills, or a refresh) picks up where it left off.
export interface SavedImport {
  name: string;
  kind: "csv" | "ofx" | "scan";
  /** The file itself, for bank files small enough to keep. */
  text?: string;
  /** The column layout, if it was changed by hand. */
  map?: ColumnMap | null;
  /** What was read from a screenshot or PDF (or from a bank file too big to keep). */
  transactions?: Transaction[];
  selected: string[];
}

const IMPORT_KEY = "aftertab:import";

export function loadImport(): SavedImport | null {
  try {
    const raw = storage()?.getItem(IMPORT_KEY);
    return raw ? (JSON.parse(raw) as SavedImport) : null;
  } catch {
    return null;
  }
}

export function saveImport(saved: SavedImport | null): void {
  const s = storage();
  if (!s) return;
  try {
    if (saved) s.setItem(IMPORT_KEY, JSON.stringify(saved));
    else s.removeItem(IMPORT_KEY);
  } catch {
    // Over the storage quota: keep going without it.
  }
}
