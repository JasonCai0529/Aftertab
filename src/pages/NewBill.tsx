import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CATEGORIES, MAX_PARTICIPANTS } from "../config";
import { centsToInput, formatCents } from "../lib/money";
import { buildSplit, isValidISODate, todayISO, type SplitMode } from "../lib/bills";
import { recentPeople } from "../lib/balances";
import { filterPeople } from "../lib/people";
import { addTag, tagSuggestions } from "../lib/tags";
import type { Person } from "../lib/types";
import { createBill } from "../data/bills";
import { describeError } from "../data/errors";
import { useFriends } from "../state/friends";
import { useProfile } from "../state/session";
import { useBills } from "../state/bills";
import { useToast } from "../state/toasts";
import { Receipt } from "../components/Receipt";
import { Avatar } from "../components/bits";
import { CategoryField, DateField, TagsField, TitleField, detailsProblem, type Details } from "../components/BillFields";
import { PersonPicker } from "../components/PersonPicker";
import { usePageTitle } from "../lib/usePageTitle";

export function NewBill() {
  usePageTitle("New bill");
  const me = useProfile();
  const { bills } = useBills();
  const { friends, loaded: friendsLoaded, isFriend } = useFriends();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const today = todayISO();

  // Bills can only be split among friends, so only friends are offered.
  const recent = useMemo(() => recentPeople(bills, me.uid, 20).filter((p) => isFriend(p.uid)), [bills, me.uid, isFriend]);
  const knownTags = useMemo(() => tagSuggestions(bills), [bills]);
  const self: Person = { uid: me.uid, username: me.username, displayName: me.displayName };

  const [details, setDetails] = useState<Details>({ title: "", date: today, category: CATEGORIES[0].id });
  const [totalText, setTotalText] = useState("");
  const [mode, setMode] = useState<SplitMode>("equal");
  const [people, setPeople] = useState<Person[]>([self]);
  // "New bill" from a tag's page starts with that tag.
  const [tags, setTags] = useState<string[]>(() => addTag([], params.get("tag") ?? "").tags);

  // "New bill with…" from a person's page: add them once the friends list has loaded.
  const withId = params.get("with");
  const prefilled = useRef(false);
  useEffect(() => {
    const person = friends.find((p) => p.uid === withId);
    if (!person || prefilled.current) return;
    prefilled.current = true;
    setPeople((list) => (list.some((x) => x.uid === person.uid) ? list : [...list, person]));
  }, [withId, friends]);
  const [customText, setCustomText] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Keep everyone's entry in step with renames, including my own made in another tab.
  const everyone = [self, ...people.slice(1).map((p) => friends.find((f) => f.uid === p.uid) ?? p)];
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
      notFriendProblem() ??
      split.problem;
    if (problem) return setError(problem);

    setBusy(true);
    try {
      const id = await createBill(
        { ...details, title: details.title.trim(), tags },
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

  // Someone may have been unfriended (e.g. in another tab) after being added here.
  function notFriendProblem(): string | null {
    const stranger = everyone.slice(1).find((p) => !isFriend(p.uid));
    return stranger ? `${stranger.displayName} isn't on your friends list anymore. Remove them or add them back.` : null;
  }

  const quickPicks = recent.filter((p) => !people.some((x) => x.uid === p.uid)).slice(0, 6);
  const taken = new Set(everyone.map((p) => p.uid));
  const full = everyone.length >= MAX_PARTICIPANTS;

  return (
    <>
      <header className="page-head">
        <h1>New bill</h1>
        <Link className="button small" to="/">
          Cancel
        </Link>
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
              <span className="money-input big">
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

          <TagsField
            value={tags}
            suggestions={knownTags}
            onChange={(next) => {
              setTags(next);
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
            ) : friendsLoaded && friends.length === 0 ? (
              <p className="hint no-friends">
                You can split bills with your friends. <Link to="/people">Add friends</Link> to get started.
              </p>
            ) : (
              <>
                <PersonPicker
                  id="person-search"
                  label="Add a friend"
                  placeholder={friendsLoaded ? "Add a friend: pick from the list or type a name" : "Loading friends…"}
                  openWhenEmpty
                  searchKey={`${friends.map((f) => f.uid + f.displayName).join(",")}|${[...taken].join(",")}`}
                  search={(q) => filterPeople(friends, q).filter((f) => !taken.has(f.uid))}
                  noMatch={(q) =>
                    q ? (
                      <>
                        None of your friends match "{q}". <Link to="/people">Add a friend</Link>
                      </>
                    ) : (
                      "Everyone on your friends list is already on this bill."
                    )
                  }
                  onPick={addPerson}
                />
                <p className="hint picker-hint">
                  Only friends can be added. <Link to="/people">Manage friends</Link>
                </p>
              </>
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
              tags,
            }}
          />
        </aside>
      </div>
    </>
  );
}
