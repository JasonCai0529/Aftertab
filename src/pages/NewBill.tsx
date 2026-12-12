import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { CATEGORIES, MAX_PARTICIPANTS } from "../config";
import { centsToInput, formatCents, parseCents } from "../lib/money";
import { buildSplit, isValidISODate, todayISO, type SplitMode } from "../lib/bills";
import { recentPeople } from "../lib/balances";
import { filterPeople } from "../lib/people";
import { addTag, tagSuggestions } from "../lib/tags";
import type { Person } from "../lib/types";
import { readPrefill } from "../lib/import/prefill";
import { advanceQueue, handOffFile, loadQueue, saveImport, saveQueue, type Draft } from "../lib/import/drafts";
import { splitByItems, type ItemClaims, type ReceiptItem } from "../lib/import/itemSplit";
import { cleanMerchant, guessCategory } from "../lib/import/merchant";
import { createBill } from "../data/bills";
import { describeError } from "../data/errors";
import { ScanError, isScannable, scanFile, type Scan } from "../data/scan";
import { useFriends } from "../state/friends";
import { useProfile } from "../state/session";
import { useBills } from "../state/bills";
import { useToast } from "../state/toasts";
import { Receipt } from "../components/Receipt";
import { Avatar } from "../components/bits";
import { CategoryField, DateField, TagsField, TitleField, detailsProblem, type Details } from "../components/BillFields";
import { PersonPicker } from "../components/PersonPicker";
import { BillSource, type Source } from "../components/BillSource";
import { DropOverlay, isBankFile, useFileDrop } from "../components/FileDrop";
import { ItemSplitEditor } from "../components/ItemSplit";
import { usePageTitle } from "../lib/usePageTitle";

type Field = "title" | "total" | "date" | "category";

/** What the form held before a scan filled it in, for Undo. */
interface Snapshot {
  details: Details;
  totalText: string;
  items: ReceiptItem[];
  claims: ItemClaims;
  mode: SplitMode;
  filled: Set<Field>;
}

/** Where this bill starts: the next one from a bank import, a link (like the Apple Pay automation), or blank. */
function startFrom(params: URLSearchParams, search: string, today: string): { draft: Draft | null; source: Source } {
  if (params.get("from") === "import") {
    const queue = loadQueue();
    if (queue) {
      const draft = queue.drafts[0]!;
      return {
        draft,
        source: {
          kind: "queue",
          position: queue.total - queue.drafts.length + 1,
          total: queue.total,
          description: draft.description,
          canRepeatPeople: Boolean(queue.lastPeople?.length),
        },
      };
    }
  }
  const prefill = readPrefill(search, today);
  if (prefill) return { draft: prefill, source: { kind: "link", from: prefill.source } };
  return { draft: null, source: { kind: "none" } };
}

function filledBy(draft: Draft | null): Set<Field> {
  const set = new Set<Field>();
  if (draft?.title) set.add("title");
  if (draft?.totalCents) set.add("total");
  if (draft?.date) set.add("date");
  if (draft?.category) set.add("category");
  return set;
}

let nextItemId = 1;
function withIds(lines: { name: string; amountCents: number }[] = []): ReceiptItem[] {
  return lines.map((l) => ({ ...l, id: `i${nextItemId++}` }));
}

export function NewBill() {
  usePageTitle("New bill");
  const me = useProfile();
  const { bills } = useBills();
  const { friends, loaded: friendsLoaded, isFriend } = useFriends();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const today = todayISO();

  // Bills can only be split among friends, so only friends are offered.
  const recent = useMemo(() => recentPeople(bills, me.uid, 20).filter((p) => isFriend(p.uid)), [bills, me.uid, isFriend]);
  const knownTags = useMemo(() => tagSuggestions(bills), [bills]);
  const self: Person = { uid: me.uid, username: me.username, displayName: me.displayName };

  const [start] = useState(() => startFrom(params, location.search, today));
  const draft = start.draft;
  const [details, setDetails] = useState<Details>({
    title: draft?.title ?? "",
    date: draft?.date && draft.date <= today ? draft.date : today,
    category: draft?.category ?? CATEGORIES[0].id,
  });
  const [totalText, setTotalText] = useState(draft?.totalCents ? centsToInput(draft.totalCents) : "");
  const [filled, setFilled] = useState<Set<Field>>(() => filledBy(draft));
  const [items, setItems] = useState<ReceiptItem[]>(() => withIds(draft?.items));
  const [claims, setClaims] = useState<ItemClaims>({});
  const [mode, setMode] = useState<SplitMode>(items.length > 1 ? "items" : "equal");
  const [source, setSource] = useState<Source>(start.source);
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
  const itemSplit =
    mode === "items" && items.length
      ? splitByItems(parseCents(totalText) ?? 0, items, claims, everyone.map((p) => p.uid))
      : null;
  const split = buildSplit({ totalText, people: everyone, mode, customText, itemCents: itemSplit?.shares });
  const nobodysItems = itemSplit?.emptyUid && everyone.length > 1 ? everyone.find((p) => p.uid === itemSplit.emptyUid) : null;
  const splitProblem = nobodysItems
    ? `${nobodysItems.uid === me.uid ? "You're" : `${nobodysItems.displayName} is`} not on any item yet. Tap their initials next to what they had, or remove them.`
    : split.problem;

  const clearError = () => setError("");
  const edited = (field: Field) =>
    setFilled((set) => {
      if (!set.has(field)) return set;
      const next = new Set(set);
      next.delete(field);
      return next;
    });

  // The latest values, for a scan that finishes after the person has carried on typing.
  const latest = useRef({ details, totalText, items, claims, mode, filled });
  latest.current = { details, totalText, items, claims, mode, filled };
  const undo = useRef<Snapshot | null>(null);
  const scanning = useRef<AbortController | null>(null);
  const previews = useRef<string[]>([]);
  useEffect(() => {
    const urls = previews.current;
    return () => {
      scanning.current?.abort();
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  /** Fills in what a receipt says, leaving alone anything typed since the scan started. */
  function applyReceipt(scan: Extract<Scan, { kind: "receipt" }>, before: Snapshot) {
    const now = latest.current;
    undo.current = now;
    const untouched = <T,>(a: T, b: T) => a === b;
    const changed = new Set(now.filled);
    const next = { ...now.details };
    if (scan.merchant && untouched(now.details.title, before.details.title)) {
      next.title = scan.merchant;
      changed.add("title");
    }
    if (scan.date && scan.date <= today && untouched(now.details.date, before.details.date)) {
      next.date = scan.date;
      changed.add("date");
    }
    if (untouched(now.details.category, before.details.category)) {
      next.category =
        scan.category !== "other" ? scan.category : guessCategory(scan.merchant, scan.items.map((i) => i.name).join(" "));
      changed.add("category");
    }
    setDetails(next);
    if (scan.totalCents && untouched(now.totalText, before.totalText)) {
      setTotalText(centsToInput(scan.totalCents));
      changed.add("total");
    }
    setFilled(changed);
    const lines = withIds(scan.items);
    setItems(lines);
    setClaims({});
    if (lines.length > 1) setMode("items");
    else if (now.mode === "items") setMode("equal");
    clearError();
  }

  async function scan(file: File) {
    scanning.current?.abort();
    const controller = new AbortController();
    scanning.current = controller;
    const preview = /^image\/(jpeg|png|gif|webp)$/.test(file.type) ? URL.createObjectURL(file) : null;
    if (preview) previews.current.push(preview);
    const before = latest.current;
    setSource({ kind: "scanning", fileName: file.name, preview });
    try {
      const result = await scanFile(file, controller.signal);
      if (controller.signal.aborted) return;
      if (result.kind === "receipt") {
        applyReceipt(result, before);
        const foreign = result.currency && result.currency !== "USD";
        setSource({
          kind: "scanned",
          fileName: file.name,
          preview,
          hasItems: result.items.length > 1,
          note: foreign ? `The receipt is in ${result.currency}, and Aftertab records dollars. Check the total.` : "",
        });
      } else if (result.kind === "transactions") {
        // A statement or a list of payments: pick from it on the import page.
        saveImport({
          name: file.name,
          kind: "scan",
          transactions: result.transactions.map((t, i) => ({
            id: `s${i}`,
            date: t.date || today,
            description: t.description,
            title: cleanMerchant(t.description),
            amountCents: t.amountCents,
            direction: t.direction,
            category: guessCategory(t.description),
          })),
          selected: [],
        });
        navigate("/new/import");
      } else {
        setSource({ kind: "failed", fileName: file.name, message: result.reason });
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setSource({
        kind: "failed",
        fileName: file.name,
        message: err instanceof ScanError ? err.message : "Couldn't read that file. Try again.",
      });
    }
  }

  function takeFile(file: File) {
    if (isBankFile(file)) {
      handOffFile(file);
      navigate("/new/import");
    } else if (isScannable(file)) {
      void scan(file);
    } else {
      toast("That kind of file can't be used. Try a photo, a screenshot, a PDF or a bank export.", { tone: "error" });
    }
  }
  const dragging = useFileDrop(takeFile);

  function undoScan() {
    const snap = undo.current;
    if (snap) {
      setDetails(snap.details);
      setTotalText(snap.totalText);
      setItems(snap.items);
      setClaims(snap.claims);
      setMode(snap.mode);
      setFilled(snap.filled);
    }
    undo.current = null;
    setSource({ kind: "none" });
    clearError();
  }

  function skipDraft() {
    const rest = advanceQueue();
    navigate(rest ? "/new?from=import" : "/new/import", { replace: true });
  }

  function stopImporting() {
    saveQueue(null);
    navigate("/new", { replace: true });
  }

  function repeatPeople() {
    for (const p of loadQueue()?.lastPeople ?? []) {
      const friend = friends.find((f) => f.uid === p.uid);
      if (friend && everyone.length < MAX_PARTICIPANTS) addPerson(friend);
    }
  }

  function changeMode(next: SplitMode) {
    if (next === "custom") {
      // Start from the current split so people only adjust what differs.
      const from = buildSplit({ totalText, people: everyone, mode: mode === "items" ? "items" : "equal", itemCents: itemSplit?.shares });
      setCustomText((prev) => {
        const filledIn = mode === "items" ? {} : { ...prev };
        for (const s of from.shares) {
          if (s.amountCents != null && !filledIn[s.uid]) filledIn[s.uid] = centsToInput(s.amountCents);
        }
        return filledIn;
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

  function toggleClaim(itemId: string, uid: string) {
    setClaims((c) => {
      const who = c[itemId] ?? [];
      return { ...c, [itemId]: who.includes(uid) ? who.filter((u) => u !== uid) : [...who, uid] };
    });
    clearError();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem =
      detailsProblem(details, today) ??
      (isValidISODate(details.date) ? null : "Pick a valid date.") ??
      notFriendProblem() ??
      (split.problem && splitProblem);
    if (problem) return setError(problem);

    setBusy(true);
    try {
      const id = await createBill(
        { ...details, title: details.title.trim(), tags },
        split.shares.map((s) => ({ ...s, amountCents: s.amountCents! })),
        me,
        (err) => toast(describeError(err), { tone: "error" })
      );
      if (source.kind === "queue") {
        const rest = advanceQueue(everyone.slice(1));
        if (rest) {
          const left = rest.drafts.length;
          toast(`Bill added. ${left} more to go.`, { tone: "success" });
          navigate("/new?from=import", { replace: true });
          return;
        }
        toast("Bill added. That was the last one.", { tone: "success" });
      } else {
        toast("Bill added.", { tone: "success" });
      }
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
  const modes: SplitMode[] = items.length ? ["equal", "items", "custom"] : ["equal", "custom"];
  const modeLabel: Record<SplitMode, string> = { equal: "Evenly", items: "By item", custom: "Custom amounts" };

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
          <BillSource
            source={source}
            onFile={takeFile}
            onCancelScan={() => {
              scanning.current?.abort();
              setSource({ kind: "none" });
            }}
            onUndo={undoScan}
            onDismiss={() => (source.kind === "link" ? navigate("/new", { replace: true }) : setSource({ kind: "none" }))}
            onSkip={skipDraft}
            onStopImport={stopImporting}
            onRepeatPeople={repeatPeople}
          />

          <TitleField
            value={details.title}
            filled={filled.has("title")}
            onChange={(title) => {
              setDetails((d) => ({ ...d, title }));
              edited("title");
              clearError();
            }}
          />

          <div className="field-row">
            <label className={`field${filled.has("total") ? " is-filled" : ""}`}>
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
                    edited("total");
                    clearError();
                  }}
                />
              </span>
            </label>
            <DateField
              value={details.date}
              max={today}
              filled={filled.has("date")}
              onChange={(date) => {
                setDetails((d) => ({ ...d, date }));
                edited("date");
                clearError();
              }}
            />
          </div>

          <CategoryField
            value={details.category}
            filled={filled.has("category")}
            onChange={(category) => {
              setDetails((d) => ({ ...d, category }));
              edited("category");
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
              {modes.map((m) => (
                <label key={m}>
                  <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => changeMode(m)} />
                  <span>{modeLabel[m]}</span>
                </label>
              ))}
            </div>
            {mode === "items" && itemSplit && (
              <ItemSplitEditor items={items} claims={claims} people={everyone} split={itemSplit} onToggle={toggleClaim} />
            )}
            <p
              className={`hint${split.problem && mode !== "equal" && (mode === "custom" || nobodysItems) ? " is-off" : ""}`}
              id="split-note"
              aria-live="polite"
            >
              {nobodysItems ? splitProblem : split.note}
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
      {dragging && (
        <DropOverlay
          title="Drop to fill in this bill"
          detail="Receipts, screenshots and PDFs are read for you. Bank files open the import."
        />
      )}
    </>
  );
}
