import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CATEGORIES, MAX_PARTICIPANTS } from "../config";
import { centsToInput, formatCents } from "../lib/money";
import { buildSplit, isValidISODate, todayISO, type SplitMode } from "../lib/bills";
import { recentPeople } from "../lib/balances";
import type { Person } from "../lib/types";
import { createBill } from "../data/bills";
import { searchUsers } from "../data/accounts";
import { describeError } from "../data/errors";
import { useProfile } from "../state/session";
import { useBills } from "../state/bills";
import { useToast } from "../state/toasts";
import { Receipt } from "../components/Receipt";
import { Avatar } from "../components/bits";
import { CategoryField, DateField, TitleField, detailsProblem, type Details } from "../components/BillFields";
import { usePageTitle } from "../lib/usePageTitle";

export function NewBill() {
  usePageTitle("New bill");
  const me = useProfile();
  const { bills } = useBills();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const today = todayISO();

  const recent = useMemo(() => recentPeople(bills, me.uid), [bills, me.uid]);
  const self: Person = { uid: me.uid, username: me.username, displayName: me.displayName };

  const [details, setDetails] = useState<Details>({ title: "", date: today, category: CATEGORIES[0].id });
  const [totalText, setTotalText] = useState("");
  const [mode, setMode] = useState<SplitMode>("equal");
  const [people, setPeople] = useState<Person[]>([self]);

  // "New bill with…" from a person's page: add them once their details have loaded.
  const withId = params.get("with");
  const prefilled = useRef(false);
  useEffect(() => {
    const person = recent.find((p) => p.uid === withId);
    if (!person || prefilled.current) return;
    prefilled.current = true;
    setPeople((list) => (list.some((x) => x.uid === person.uid) ? list : [...list, person]));
  }, [withId, recent]);
  const [customText, setCustomText] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Keep my own entry in step with a rename made in another tab.
  const everyone = [self, ...people.slice(1)];
  const split = buildSplit({ totalText, people: everyone, mode, customText });

  const clearError = () => setError("");

  function changeMode(next: SplitMode) {
    if (next === "custom") {
      // Start from the even split so people only adjust what differs.
      const even = buildSplit({ totalText, people: everyone, mode: "equal" });
      setCustomText((prev) => {
        const filled = { ...prev };
        for (const s of even.shares) {
          if (s.amountCents != null && !filled[s.uid]) filled[s.uid] = centsToInput(s.amountCents);
        }
        return filled;
      });
    }
    setMode(next);
    clearError();
  }

  function addPerson(p: Person) {
    setPeople((list) => (list.some((x) => x.uid === p.uid) ? list : [...list, p]));
    clearError();
  }

  function removePerson(uid: string) {
    setPeople((list) => list.filter((p) => p.uid !== uid));
    setCustomText((c) => {
      const next = { ...c };
      delete next[uid];
      return next;
    });
    clearError();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem =
      detailsProblem(details, today) ??
      (isValidISODate(details.date) ? null : "Pick a valid date.") ??
      split.problem;
    if (problem) return setError(problem);

    setBusy(true);
    try {
      const id = await createBill(
        { ...details, title: details.title.trim() },
        split.shares.map((s) => ({ ...s, amountCents: s.amountCents! })),
        me,
        (err) => toast(describeError(err), { tone: "error" })
      );
      toast("Bill added.", { tone: "success" });
      navigate(`/bills/${encodeURIComponent(id)}`, { replace: true });
    } catch (err) {
      setError(describeError(err));
      setBusy(false);
    }
  }

  const quickPicks = recent.filter((p) => !people.some((x) => x.uid === p.uid)).slice(0, 6);
  const full = everyone.length >= MAX_PARTICIPANTS;

  return (
    <>
      <header className="page-head">
        <h1>New bill</h1>
        <Link to="/">Cancel</Link>
      </header>
      <div className="new-bill">
        <form id="bill-form" className="panel bill-form" noValidate onSubmit={submit}>
          <TitleField
            value={details.title}
            onChange={(title) => {
              setDetails((d) => ({ ...d, title }));
              clearError();
            }}
          />

          <div className="field-row">
            <label className="field">
              <span className="field-label">Total</span>
              <span className="money-input">
                <span aria-hidden="true">$</span>
                <input
                  name="total"
                  inputMode="decimal"
                  placeholder="0.00"
                  required
                  value={totalText}
                  onChange={(e) => {
                    setTotalText(e.target.value);
                    clearError();
                  }}
                />
              </span>
            </label>
            <DateField
              value={details.date}
              max={today}
              onChange={(date) => {
                setDetails((d) => ({ ...d, date }));
                clearError();
              }}
            />
          </div>

          <CategoryField
            value={details.category}
            onChange={(category) => {
              setDetails((d) => ({ ...d, category }));
              clearError();
            }}
          />

          <fieldset className="field">
            <legend className="field-label">Who's splitting it?</legend>
            <ul className="people" id="people">
              {split.shares.map((p) => (
                <li className="person" key={p.uid}>
                  <span className="person-name">
                    {p.displayName}
                    {p.uid === me.uid ? " (you)" : ""}
                    <span className="person-username">@{p.username}</span>
                  </span>
                  {mode === "custom" ? (
                    <span className="money-input small">
                      <span aria-hidden="true">$</span>
                      <input
                        inputMode="decimal"
                        placeholder="0.00"
                        aria-label={`${p.displayName}'s share`}
                        value={customText[p.uid] ?? ""}
                        onChange={(e) => {
                          setCustomText((c) => ({ ...c, [p.uid]: e.target.value }));
                          clearError();
                        }}
                      />
                    </span>
                  ) : (
                    <span className="person-amount">
                      {p.amountCents == null ? "" : formatCents(p.amountCents)}
                    </span>
                  )}
                  {p.uid === me.uid ? (
                    <span className="remove-placeholder" />
                  ) : (
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Remove ${p.displayName}`}
                      onClick={() => removePerson(p.uid)}
                    >
                      ×
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {full ? (
              <p className="hint">A bill can have up to {MAX_PARTICIPANTS} people.</p>
            ) : (
              <PersonSearch exclude={everyone.map((p) => p.uid)} onPick={addPerson} />
            )}
            {quickPicks.length > 0 && !full && (
              <div className="quick-picks">
                <span className="hint">Recent:</span>
                {quickPicks.map((p) => (
                  <button
                    type="button"
                    key={p.uid}
                    className="quick-pick"
                    onClick={() => addPerson(p)}
                    aria-label={`Add ${p.displayName} (@${p.username})`}
                  >
                    <Avatar name={p.displayName} />
                    {p.displayName.split(" ")[0]}
                  </button>
                ))}
              </div>
            )}
          </fieldset>

          <fieldset className="field">
            <legend className="field-label">How to split</legend>
            <div className="segmented">
              {(["equal", "custom"] as const).map((m) => (
                <label key={m}>
                  <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => changeMode(m)} />
                  <span>{m === "equal" ? "Evenly" : "Custom amounts"}</span>
                </label>
              ))}
            </div>
            <p
              className={`hint${split.problem && mode === "custom" ? " is-off" : ""}`}
              id="split-note"
              aria-live="polite"
            >
              {split.note}
            </p>
          </fieldset>

          <p className="form-error" id="bill-error" role="alert">
            {error}
          </p>
          <button className="button primary wide" type="submit" disabled={busy}>
            {busy ? "Adding…" : "Add bill"}
          </button>
        </form>

        <aside className="preview" aria-label="Preview">
          <Receipt
            uid={me.uid}
            bill={{
              title: details.title.trim(),
              category: details.category,
              date: details.date,
              createdBy: me.uid,
              createdByName: me.displayName,
              totalCents: split.totalCents ?? 0,
              participantIds: split.shares.map((s) => s.uid),
              shares: Object.fromEntries(
                split.shares.map((s) => [
                  s.uid,
                  { name: s.displayName, username: s.username, amountCents: s.amountCents ?? 0 },
                ])
              ),
              paid: { [me.uid]: null },
            }}
          />
        </aside>
      </div>
    </>
  );
}

/** Find people by username. An ARIA combobox: arrows to move, Enter to add, Escape to close. */
function PersonSearch({ exclude, onPick }: { exclude: string[]; onPick: (p: Person) => void }) {
  const toast = useToast();
  const listId = useId();
  const [text, setText] = useState("");
  const [results, setResults] = useState<Person[] | null>(null);
  const [active, setActive] = useState(0);
  const latest = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const excludeKey = exclude.join(",");

  useEffect(() => {
    const query = text.trim();
    if (!query) {
      setResults(null);
      return;
    }
    const token = ++latest.current;
    const timer = setTimeout(async () => {
      try {
        const found = await searchUsers(query);
        if (token !== latest.current) return; // a newer search is in flight
        const taken = new Set(excludeKey.split(","));
        setResults(found.filter((u) => !taken.has(u.uid)));
        setActive(0);
      } catch (err) {
        toast(describeError(err), { tone: "error" });
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [text, excludeKey, toast]);

  const open = results !== null;

  function pick(p: Person) {
    onPick(p);
    setText("");
    setResults(null);
    inputRef.current?.focus();
  }

  return (
    <div className="person-search">
      <input
        ref={inputRef}
        id="person-search"
        placeholder="Add someone by username"
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && results.length ? `${listId}-${active}` : undefined}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => setResults(null)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault(); // don't submit the form
            const choice = results?.[active];
            if (choice) pick(choice);
          } else if (e.key === "Escape") {
            setResults(null);
          } else if (e.key === "ArrowDown" && results?.length) {
            e.preventDefault();
            setActive((i) => (i + 1) % results.length);
          } else if (e.key === "ArrowUp" && results?.length) {
            e.preventDefault();
            setActive((i) => (i - 1 + results.length) % results.length);
          }
        }}
      />
      {open && (
        <ul id={listId} className="suggestions" role="listbox">
          {results.length ? (
            results.map((u, i) => (
              <li
                key={u.uid}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault(); // keep focus in the search box
                  pick(u);
                }}
              >
                <strong>{u.displayName}</strong> <span>@{u.username}</span>
              </li>
            ))
          ) : (
            <li className="no-match">No one with a username starting "{text.trim()}"</li>
          )}
        </ul>
      )}
    </div>
  );
}
