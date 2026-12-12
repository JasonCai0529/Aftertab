// Reading the transaction files banks let you download: CSV in its many dialects, and
// OFX / QFX (Quicken, Money). Everything here runs on the device; nothing is uploaded.

import type { CategoryId } from "../../config";
import { parseAmount } from "./amount";
import { parseCsv } from "./csv";
import { detectDateOrder, parseDate, type DateOrder } from "./dates";
import { cleanMerchant, guessCategory } from "./merchant";

export interface Transaction {
  /** Unique within one import. */
  id: string;
  /** YYYY-MM-DD, or "" when the statement didn't say. */
  date: string;
  /** The statement's own wording. */
  description: string;
  /** Cleaned up for a bill name. */
  title: string;
  /** Always positive; `direction` says which way it went. */
  amountCents: number;
  /** "out" is spending; "in" is money received (refunds, deposits, payments to a card). */
  direction: "out" | "in";
  category: CategoryId;
}

/** Which column holds what. -1 means the file has no such column. */
export interface ColumnMap {
  /** The row with the column names, or -1 when the file has none. */
  headerRow: number;
  date: number;
  description: number;
  /** A single signed amount column... */
  amount: number;
  /** ...or separate columns for money out and money in. */
  debit: number;
  credit: number;
  /** The bank's own category, if it gives one. */
  category: number;
  /** In a single amount column, whether spending shows as negative or positive numbers. */
  spending: "negative" | "positive";
  dateOrder: DateOrder;
}

// Column names banks use, best first.
// A few common non-English names too (German, Spanish, French, Italian, Dutch, Portuguese).
const DATE_NAMES = [/^trans(?:action|\.)? ?date$/, /^date$/, /^(?:transaction )?date/, /^(?:started|completed) date$/, /date/, /^(?:datum|fecha|data)$/];
const DESCRIPTION_NAMES = [/^merchant(?: name)?$/, /^payee$/, /^description$/, /description/, /^name$/, /^details$/, /^narrative$/, /^memo$/, /^reference$/, /^particulars$/, /beschreibung|verwendungszweck|empf[aä]nger|descripci[oó]n|concepto|libell[eé]|descrizione|omschrijving|descri[cç][aã]o/];
const AMOUNT_NAMES = [/^amount\b/, /^(?:transaction )?amount/, /amount/, /^value$/, /^sum$/, /^(?:betrag|importe|montant|importo|bedrag|valor)\b/];
const DEBIT_NAMES = [/debit/, /withdrawal/, /money out/, /paid out/, /outflow/, /spent/, /^out$/];
const CREDIT_NAMES = [/^credit(?! card)/, /credit amount/, /deposit/, /money in/, /paid in/, /inflow/, /received/, /^in$/];
const CATEGORY_NAMES = [/^category$/, /category/];

function findColumn(headers: string[], patterns: RegExp[], skip: Set<number>, avoid?: RegExp): number {
  for (const pattern of patterns) {
    const i = headers.findIndex((h, idx) => !skip.has(idx) && pattern.test(h) && !(avoid && avoid.test(h)));
    if (i >= 0) return i;
  }
  return -1;
}

function share<T>(cells: T[], test: (c: T) => boolean): number {
  return cells.length ? cells.filter(test).length / cells.length : 0;
}

const isDateCell = (c: string) => parseDate(c, "mdy") !== null || parseDate(c, "dmy") !== null;
const isAmountCell = (c: string) => /\d/.test(c) && parseAmount(c) !== null && !isDateCell(c);

/** Guesses the layout of a bank CSV. Null when it doesn't look like a list of transactions. */
export function guessColumns(rows: string[][]): ColumnMap | null {
  if (!rows.length) return null;
  const base = { amount: -1, debit: -1, credit: -1, category: -1, spending: "negative" as const, dateOrder: "mdy" as const };

  // A header row: names a date and some kind of amount. Some banks put a summary above it.
  let map: ColumnMap | null = null;
  for (let r = 0; r < Math.min(rows.length, 30) && !map; r++) {
    const headers = rows[r]!.map((h) => h.toLowerCase().replace(/\s+/g, " ").trim());
    const used = new Set<number>();
    const date = findColumn(headers, DATE_NAMES, used);
    if (date < 0) continue;
    used.add(date);
    const debit = findColumn(headers, DEBIT_NAMES, used, /balance/);
    if (debit >= 0) used.add(debit);
    const credit = findColumn(headers, CREDIT_NAMES, used, /balance/);
    if (credit >= 0) used.add(credit);
    const amount = debit >= 0 && credit >= 0 ? -1 : findColumn(headers, AMOUNT_NAMES, used, /balance/);
    if (amount < 0 && (debit < 0 || credit < 0)) continue;
    if (amount >= 0) used.add(amount);
    const description = findColumn(headers, DESCRIPTION_NAMES, used);
    if (description >= 0) used.add(description);
    const category = findColumn(headers, CATEGORY_NAMES, used);
    map = { ...base, headerRow: r, date, description, amount, debit: amount >= 0 ? -1 : debit, credit: amount >= 0 ? -1 : credit, category };
  }

  // No names: work it out from what's in the columns.
  if (!map) {
    let body = rows.filter((row) => row.length >= 2).slice(0, 200);
    // Names we don't recognize are still names: a first row with no dates in it.
    const headerRow = body.length > 1 && !body[0]!.some(isDateCell) ? rows.indexOf(body[0]!) : -1;
    if (headerRow >= 0) body = body.slice(1);
    const width = Math.max(...body.map((r) => r.length));
    const column = (i: number) => body.map((r) => r[i] ?? "");
    let date = -1;
    let amount = -1;
    let description = -1;
    let bestLetters = 0;
    for (let i = 0; i < width; i++) {
      const cells = column(i);
      if (date < 0 && share(cells, isDateCell) >= 0.8) date = i;
      else if (amount < 0 && share(cells, isAmountCell) >= 0.8) amount = i;
      else {
        const letters = cells.reduce((n, c) => n + (c.match(/[A-Za-z]/g)?.length ?? 0), 0) / cells.length;
        if (letters > bestLetters) {
          bestLetters = letters;
          description = i;
        }
      }
    }
    if (date < 0 || amount < 0) return null;
    map = { ...base, headerRow, date, amount, description };
  }

  const data = rows.slice(map.headerRow + 1);
  map.dateOrder = detectDateOrder(data.map((r) => r[map!.date] ?? ""));
  if (map.amount >= 0) {
    const amounts = data.map((r) => parseAmount(r[map!.amount] ?? "")).filter((a) => a && a.cents > 0);
    const negatives = amounts.filter((a) => a!.negative).length;
    map.spending = negatives >= amounts.length - negatives ? "negative" : "positive";
  }
  return map;
}

/** Column names for choosing columns by hand: the file's own, or "Column 3" when it has none. */
export function columnNames(rows: string[][], map: Pick<ColumnMap, "headerRow">): string[] {
  const width = Math.max(0, ...rows.slice(Math.max(map.headerRow, 0), map.headerRow + 40).map((r) => r.length));
  const header = map.headerRow >= 0 ? rows[map.headerRow]! : [];
  return Array.from({ length: width }, (_, i) => header[i]?.trim() || `Column ${i + 1}`);
}

function transaction(
  id: string,
  date: string,
  description: string,
  cents: number,
  direction: "out" | "in",
  bankCategory?: string
): Transaction {
  const clean = description.replace(/\s+/g, " ").trim();
  return {
    id,
    date,
    description: clean,
    title: cleanMerchant(description) || "Imported expense",
    amountCents: cents,
    direction,
    category: guessCategory(description, bankCategory),
  };
}

/** The transactions in a CSV, read with the given layout. Lines that aren't transactions are skipped. */
export function readCsvRows(rows: string[][], map: ColumnMap): Transaction[] {
  const out: Transaction[] = [];
  rows.slice(map.headerRow + 1).forEach((row, i) => {
    const date = parseDate(row[map.date] ?? "", map.dateOrder);
    if (!date) return;
    const description = map.description >= 0 ? (row[map.description] ?? "") : "";
    const category = map.category >= 0 ? row[map.category] : undefined;
    const id = `r${map.headerRow + 1 + i}`;

    if (map.amount >= 0) {
      const a = parseAmount(row[map.amount] ?? "");
      if (!a || a.cents === 0) return;
      const spend = map.spending === "negative" ? a.negative : !a.negative;
      out.push(transaction(id, date, description, a.cents, spend ? "out" : "in", category));
      return;
    }
    const debit = parseAmount(row[map.debit] ?? "");
    const credit = parseAmount(row[map.credit] ?? "");
    if (debit && debit.cents > 0) out.push(transaction(id, date, description, debit.cents, "out", category));
    else if (credit && credit.cents > 0) out.push(transaction(id, date, description, credit.cents, "in", category));
  });
  return out;
}

export function looksLikeOfx(text: string): boolean {
  return /OFXHEADER|<OFX>/i.test(text.slice(0, 2000));
}

/** OFX and QFX files (the same format). Amounts are signed: negative is money out. */
export function parseOfx(text: string): Transaction[] {
  const field = (block: string, tag: string) =>
    new RegExp(`<${tag}>\\s*([^<\\r\\n]*)`, "i").exec(block)?.[1]?.trim() ?? "";
  const decode = (s: string) =>
    s.replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&apos;/gi, "'").replace(/&quot;/gi, '"');

  return text
    .split(/<STMTTRN>/i)
    .slice(1)
    .flatMap((block, i) => {
      const body = block.split(/<\/STMTTRN>/i)[0]!;
      const date = parseDate(field(body, "DTPOSTED")) ?? parseDate(field(body, "DTUSER"));
      const amount = parseAmount(field(body, "TRNAMT"));
      if (!date || !amount || amount.cents === 0) return [];
      const name = decode(field(body, "NAME"));
      const memo = decode(field(body, "MEMO"));
      const description = name && memo && !memo.toLowerCase().includes(name.toLowerCase()) ? `${name} ${memo}` : name || memo;
      return [transaction(`o${i}`, date, description, amount.cents, amount.negative ? "out" : "in")];
    });
}

export interface StatementFile {
  format: "csv" | "ofx";
  rows: string[][];
  map: ColumnMap | null;
  transactions: Transaction[];
}

/** Reads a downloaded bank file. `transactions` is empty when nothing could be read. */
export function readStatement(text: string): StatementFile {
  if (looksLikeOfx(text)) return { format: "ofx", rows: [], map: null, transactions: parseOfx(text) };
  const rows = parseCsv(text);
  const map = guessColumns(rows);
  return { format: "csv", rows, map, transactions: map ? readCsvRows(rows, map) : [] };
}
