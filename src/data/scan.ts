// Sending a receipt, screenshot or PDF to /api/scan (api/scan.ts) to be read.

import { auth } from "../firebase";
import { todayISO } from "../lib/bills";
import type { CategoryId } from "../config";

export interface ScannedLine {
  name: string;
  amountCents: number;
}

/** What /api/scan sends back. Mirrors ScanResult in api/scan.ts. */
export type Scan =
  | {
      kind: "receipt";
      merchant: string;
      date: string;
      currency: string;
      totalCents: number;
      category: CategoryId;
      items: ScannedLine[];
      adjustments: ScannedLine[];
    }
  | {
      kind: "transactions";
      currency: string;
      transactions: { date: string; description: string; amountCents: number; direction: "out" | "in" }[];
    }
  | { kind: "unreadable"; reason: string };

export class ScanError extends Error {}

/** The kinds of file that can be scanned. */
export function isScannable(file: File): boolean {
  return /^image\//.test(file.type) || file.type === "application/pdf" || /\.(pdf|heic|heif)$/i.test(file.name);
}

export function isPdf(file: File): boolean {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

const MAX_PDF_BYTES = 3 * 1024 * 1024;
// Big enough for the small print on a long receipt, small enough to upload quickly.
const MAX_EDGE = 2400;
const MAX_PIXELS = 3_600_000;

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Phone photos are many megabytes: shrink to what's needed to read the print, as a JPEG. */
async function shrinkImage(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new ScanError("This browser can't open that image. Try a screenshot, or save the photo as a JPEG first.");
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height), Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ScanError("This browser can't prepare that image. Try another browser.");
  ctx.fillStyle = "#fff"; // transparent screenshots read better on white
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
  if (!blob) throw new ScanError("This browser can't prepare that image. Try another browser.");
  return blob;
}

async function prepare(file: File): Promise<{ mediaType: string; data: string }> {
  if (isPdf(file)) {
    if (file.size > MAX_PDF_BYTES) throw new ScanError("That PDF is over 3 MB. Try a screenshot of the page instead.");
    return { mediaType: "application/pdf", data: await toBase64(file) };
  }
  return { mediaType: "image/jpeg", data: await toBase64(await shrinkImage(file)) };
}

/** Reads a receipt, a screenshot of a payment or a statement. Throws ScanError with a message for people. */
export async function scanFile(file: File, signal?: AbortSignal): Promise<Scan & { remaining?: number }> {
  if (!isScannable(file)) throw new ScanError("That kind of file can't be scanned. Use a photo, a screenshot or a PDF.");
  const body = { ...(await prepare(file)), today: todayISO() };
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new ScanError("Sign in again to scan receipts.");

  let res: Response;
  try {
    res = await fetch("/api/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new ScanError(navigator.onLine ? "Couldn't reach Aftertab. Try again." : "You're offline. Scanning needs a connection.");
  }

  const data = (await res.json().catch(() => null)) as (Scan & { remaining?: number; error?: string }) | null;
  if (res.ok && data && "kind" in data) return data;
  if (res.status === 413) throw new ScanError("That file is too big. Try a screenshot or a smaller photo.");
  if (res.status === 504) throw new ScanError("Reading that took too long. Try again, or try a screenshot.");
  throw new ScanError(data?.error ?? "Scanning isn't available here.");
}
