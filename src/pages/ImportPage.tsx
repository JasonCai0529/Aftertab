// Import from your bank: open the transactions file your bank lets you download (or a
// screenshot or PDF of a statement), tick the shared ones, and add them one after another.

import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { formatBillDate } from "../lib/bills";
import { formatCents } from "../lib/money";
import { usePageTitle } from "../lib/usePageTitle";
import { columnNames, parseOfx, readCsvRows, readStatement, type ColumnMap, type Transaction } from "../lib/import/statement";
import { cleanMerchant, guessCategory } from "../lib/import/merchant";
import { loadImport, saveImport, saveQueue, takeHandedOffFile, type Draft } from "../lib/import/drafts";
import { ScanError, isScannable, scanFile } from "../data/scan";
import { useBills } from "../state/bills";
import { useProfile } from "../state/session";
import { useToast } from "../state/toasts";
import { DateTile } from "../components/bits";
import { DropOverlay, SourceIcon, isBankFile, useFileDrop } from "../components/FileDrop";

interface Loaded {
  name: string;
  kind: "csv" | "ofx" | "scan";
  /** The bank file's text, kept so the columns can be changed. */
  text?: string;
  rows: string[][];
  map: ColumnMap | null;
  transactions: Transaction[];
}

type Status = { kind: "idle" } | { kind: "reading"; name: string } | { kind: "error"; message: string };

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const KEEP_TEXT_CHARS = 1_500_000;
const MAX_AT_ONCE = 20;
const ACCEPT = ".csv,.ofx,.qfx,.qbo,.tsv,.txt,text/csv,image/*,application/pdf";

/** Picks up an import from earlier in this tab. */
function restore(): { loaded: Loaded | null; selected: string[] } {
  const saved = loadImport();
  if (!saved) return { loaded: null, selected: [] };
  let loaded: Loaded | null = null;
  if (saved.text && saved.kind === "csv") {
    const file = readStatement(saved.text);
    const map = saved.map ?? file.map;
    loaded = { name: saved.name, kind: "csv", text: saved.text, rows: file.rows, map, transactions: map ? readCsvRows(file.rows, map) : [] };
  } else if (saved.text && saved.kind === "ofx") {
    loaded = { name: saved.name, kind: "ofx", text: saved.text, rows: [], map: null, transactions: parseOfx(saved.text) };
  } else if (saved.transactions?.length) {
    loaded = { name: saved.name, kind: saved.kind, rows: [], map: null, transactions: saved.transactions };
  }
  return { loaded: loaded?.transactions.length ? loaded : null, selected: saved.selected ?? [] };
}

function remember(loaded: Loaded, selected: Set<string>) {
  saveImport({
    name: loaded.name,
    kind: loaded.kind,
    text: loaded.text,
    map: loaded.map,
    transactions: loaded.text ? undefined : loaded.transactions,
    selected: [...selected],
  });
}

function daysApart(a: string, b: string): number {
  return Math.abs(new Date(`${a}T00:00:00`).getTime() - new Date(`${b}T00:00:00`).getTime()) / 86_400_000;
}

export function ImportPage() {
  usePageTitle("Import from your bank");
  const me = useProfile();
  const { bills } = useBills();
  const toast = useToast();
  const navigate = useNavigate();
  const [initial] = useState(restore);
  const [loaded, setLoaded] = useState<Loaded | null>(initial.loaded);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initial.selected));
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [query, setQuery] = useState("");
  const [everything, setEverything] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const scanning = useRef<AbortController | null>(null);

  // Keep the place for coming back after adding some of the bills.
  useEffect(() => {
    if (loaded) remember(loaded, selected);
  }, [loaded, selected]);

  async function open(file: File) {
    scanning.current?.abort();
    setStatus({ kind: "reading", name: file.name });
    try {
      if (isBankFile(file) || !isScannable(file)) {
        if (file.size > MAX_FILE_BYTES) throw new ScanError("That file is over 5 MB. Download a shorter range of dates.");
        const text = await file.text();
        const statement = readStatement(text);
        if (!statement.transactions.length) {
          throw new ScanError(
            `Couldn't find any transactions in ${file.name}. Use the CSV, OFX or QFX download from your bank's website.`
          );
        }
        setLoaded({
          name: file.name,
          kind: statement.format,
          text: text.length <= KEEP_TEXT_CHARS ? text : undefined,
          rows: statement.rows,
          map: statement.map,
          transactions: statement.transactions,
        });
      } else {
        const controller = new AbortController();
        scanning.current = controller;
        const result = await scanFile(file, controller.signal);
        if (controller.signal.aborted) return;
        if (result.kind === "unreadable") throw new ScanError(result.reason);
        if (result.kind === "receipt") {
          // One purchase, not a statement: straight to the form, with its items.
          saveQueue({
            drafts: [
              {
                title: result.merchant,
                totalCents: result.totalCents || null,
                date: result.date || null,
                category: result.category,
                items: result.items,
              },
            ],
            total: 1,
          });
          navigate("/new?from=import");
          return;
        }
        const today = new Date().toISOString().slice(0, 10);
        setLoaded({
          name: file.name,
          kind: "scan",
          rows: [],
          map: null,
          transactions: result.transactions.map((t, i) => ({
            id: `s${i}`,
            date: t.date || today,
            description: t.description,
            title: cleanMerchant(t.description),
            amountCents: t.amountCents,
            direction: t.direction,
            category: guessCategory(t.description),
          })),
        });
      }
      setSelected(new Set());
      setQuery("");
      setStatus({ kind: "idle" });
    } catch (err) {
      if (scanning.current?.signal.aborted) return;
      setStatus({ kind: "error", message: err instanceof ScanError ? err.message : `Couldn't open ${file.name}.` });
    }
  }

  // A file dropped on the new-bill form.
  useEffect(() => {
    const file = takeHandedOffFile();
    if (file) void open(file);
    return () => scanning.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dragging = useFileDrop((file) => void open(file));

  function remap(map: ColumnMap) {
    if (!loaded) return;
    const transactions = readCsvRows(loaded.rows, map);
    setLoaded({ ...loaded, map, transactions });
    setSelected((s) => new Set([...s].filter((id) => transactions.some((t) => t.id === id))));
  }

  function toggle(t: Transaction) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(t.id)) next.delete(t.id);
      else if (next.size >= MAX_AT_ONCE) {
        toast(`You can add up to ${MAX_AT_ONCE} at a time. Add these, then come back for the rest.`);
        return s;
      } else next.add(t.id);
      return next;
    });
  }

  function startSplitting() {
    if (!loaded) return;
    const chosen = loaded.transactions.filter((t) => selected.has(t.id));
    const drafts: Draft[] = chosen.map((t) => ({
      title: t.title,
      totalCents: t.amountCents,
      date: t.date || null,
      category: t.category === "other" ? null : t.category,
      description: t.description,
    }));
    saveQueue({ drafts, total: drafts.length });
    // Coming back, start with nothing ticked: the page unmounts before the effect would save it.
    remember(loaded, new Set());
    navigate("/new?from=import");
  }

  function startOver() {
    scanning.current?.abort();
    saveImport(null);
    setLoaded(null);
    setSelected(new Set());
    setStatus({ kind: "idle" });
  }

  // Bills you've already added for the same amount within a few days: probably this one.
  const mine = useMemo(() => bills.filter((b) => b.createdBy === me.uid), [bills, me.uid]);
  const alreadyAdded = (t: Transaction) =>
    t.direction === "out" && mine.some((b) => b.totalCents === t.amountCents && daysApart(b.date, t.date) <= 3);

  const fileInput = (
    <input
      ref={input}
      type="file"
      accept={ACCEPT}
      hidden
      data-testid="import-input"
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) void open(file);
      }}
    />
  );

  const overlay = dragging && (
    <DropOverlay title="Drop to import" detail="A CSV, OFX or QFX file from your bank, or a screenshot or PDF of a statement." />
  );

  const head = (
    <header className="page-head">
      <div>
        <h1>Import from your bank</h1>
        <p className="page-lede">Pick out the shared payments, then add them one after another.</p>
      </div>
      <Link className="button small" to="/new">
        Back to new bill
      </Link>
    </header>
  );

  if (!loaded) {
    const reading = status.kind === "reading";
    return (
      <>
        {head}
        <div className="import-start">
          <section className={`panel drop-zone${reading ? " is-reading" : ""}`} aria-busy={reading}>
            <SourceIcon name={reading ? "file" : "drop"} />
            <h2>{reading ? `Reading ${status.name}…` : "Drop your bank's download here"}</h2>
            <p>
              {reading
                ? "Screenshots and PDFs take a few seconds."
                : "A CSV, OFX or QFX file. A screenshot or PDF of your statement works too."}
            </p>
            {!reading && (
              <button type="button" className="button primary" onClick={() => input.current?.click()}>
                Choose a file
              </button>
            )}
            {status.kind === "error" && (
              <p className="form-error" role="alert">
                {status.message}
              </p>
            )}
            {fileInput}
          </section>
          <aside className="import-help">
            <h2>Where to find it</h2>
            <p>
              On your bank's website or app, open the account or card and look for <strong>Download</strong> or{" "}
              <strong>Export</strong>. Choose CSV (or Quicken, QFX or OFX) and dates that cover the shared spending.
            </p>
            <h2>What happens to it</h2>
            <p>
              Bank files are read on this device and never leave it. Screenshots and PDFs are sent to Claude, an AI
              model made by Anthropic, to be read. Aftertab doesn't keep them.
            </p>
          </aside>
        </div>
        {overlay}
      </>
    );
  }

  const q = query.trim().toLowerCase();
  const spending = loaded.transactions.filter((t) => t.direction === "out");
  const shown = loaded.transactions.filter(
    (t) =>
      (everything || t.direction === "out") &&
      (!q || `${t.title} ${t.description} ${formatCents(t.amountCents)}`.toLowerCase().includes(q))
  );
  const chosen = loaded.transactions.filter((t) => selected.has(t.id));
  const chosenTotal = chosen.reduce((s, t) => s + t.amountCents, 0);
  const dates = loaded.transactions.map((t) => t.date).filter(Boolean).sort();
  const names = loaded.map ? columnNames(loaded.rows, loaded.map) : [];

  return (
    <>
      {head}
      <section className="panel import-file">
        <div className="import-file-head">
          <span className="source-thumb is-icon" aria-hidden="true">
            <SourceIcon name={loaded.kind === "scan" ? "scan" : "bank"} />
          </span>
          <div className="import-file-text">
            <strong>{loaded.name}</strong>
            <span>
              {spending.length} {spending.length === 1 ? "payment" : "payments"}
              {dates.length > 0 && `, ${formatBillDate(dates[0]!)} to ${formatBillDate(dates[dates.length - 1]!)}`}
            </span>
          </div>
          <button type="button" className="link-button" onClick={startOver}>
            Use another file
          </button>
        </div>

        {loaded.map && (
          <details className="columns">
            <summary>
              Not reading the file right? <span>Choose the columns</span>
            </summary>
            <div className="columns-grid">
              <ColumnSelect label="Date" names={names} value={loaded.map.date} onChange={(date) => remap({ ...loaded.map!, date })} />
              <ColumnSelect
                label="Description"
                names={names}
                value={loaded.map.description}
                onChange={(description) => remap({ ...loaded.map!, description })}
              />
              {loaded.map.amount >= 0 ? (
                <ColumnSelect label="Amount" names={names} value={loaded.map.amount} onChange={(amount) => remap({ ...loaded.map!, amount })} />
              ) : (
                <>
                  <ColumnSelect label="Money out" names={names} value={loaded.map.debit} onChange={(debit) => remap({ ...loaded.map!, debit })} />
                  <ColumnSelect label="Money in" names={names} value={loaded.map.credit} onChange={(credit) => remap({ ...loaded.map!, credit })} />
                </>
              )}
              {loaded.map.amount >= 0 && (
                <label className="field">
                  <span className="field-label">Spending shows as</span>
                  <select
                    value={loaded.map.spending}
                    onChange={(e) => remap({ ...loaded.map!, spending: e.target.value as ColumnMap["spending"] })}
                  >
                    <option value="negative">Negative, like −12.00</option>
                    <option value="positive">Positive, like 12.00</option>
                  </select>
                </label>
              )}
              <label className="field">
                <span className="field-label">Dates are written</span>
                <select
                  value={loaded.map.dateOrder}
                  onChange={(e) => remap({ ...loaded.map!, dateOrder: e.target.value as ColumnMap["dateOrder"] })}
                >
                  <option value="mdy">Month first, like 03/14</option>
                  <option value="dmy">Day first, like 14/03</option>
                </select>
              </label>
            </div>
          </details>
        )}

        <div className="import-tools">
          <input
            type="search"
            className="import-search"
            placeholder="Search payments"
            aria-label="Search payments"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="segmented">
            <label>
              <input type="radio" name="show" checked={!everything} onChange={() => setEverything(false)} />
              <span>Spending</span>
            </label>
            <label>
              <input type="radio" name="show" checked={everything} onChange={() => setEverything(true)} />
              <span>Everything</span>
            </label>
          </div>
        </div>

        {shown.length ? (
          <ul className="txn-list" aria-label="Payments">
            {shown.map((t) => {
              const added = alreadyAdded(t);
              const on = selected.has(t.id);
              return (
                <li key={t.id}>
                  <label className={`txn${on ? " is-selected" : ""}${added ? " is-added" : ""}${t.direction === "in" ? " is-in" : ""}`}>
                    <input type="checkbox" checked={on} onChange={() => toggle(t)} />
                    <span className="txn-check" aria-hidden="true" />
                    <DateTile date={t.date} category={t.category} />
                    <span className="txn-text">
                      <strong>{t.title}</strong>
                      {t.description.toLowerCase() !== t.title.toLowerCase() && <span>{t.description}</span>}
                    </span>
                    {added && <span className="txn-badge">Already a bill</span>}
                    <span className="txn-amount">
                      {t.direction === "in" ? "+" : ""}
                      {formatCents(t.amountCents)}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="empty">{q ? `No payments match "${query.trim()}".` : "Nothing to show."}</p>
        )}
      </section>

      <div className={`import-bar${chosen.length ? " is-active" : ""}`} aria-live="polite">
        <span className="import-bar-count">
          {chosen.length ? (
            <>
              <strong>{chosen.length} selected</strong>
              <span>{formatCents(chosenTotal)} in all</span>
            </>
          ) : (
            <span>Tick the payments you shared</span>
          )}
        </span>
        {chosen.length > 0 && (
          <button type="button" className="link-button" onClick={() => setSelected(new Set())}>
            Clear
          </button>
        )}
        <button type="button" className="button primary" disabled={!chosen.length} onClick={startSplitting}>
          {chosen.length > 1 ? `Split ${chosen.length} bills` : "Split this bill"}
        </button>
      </div>
      {overlay}
    </>
  );
}

function ColumnSelect({
  label,
  names,
  value,
  onChange,
}: {
  label: string;
  names: string[];
  value: number;
  onChange: (index: number) => void;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {value < 0 && <option value={-1}>None</option>}
        {names.map((name, i) => (
          <option key={i} value={i}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
