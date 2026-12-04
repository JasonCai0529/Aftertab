import { Link, useSearchParams } from "react-router-dom";
import { formatCents } from "../lib/money";
import { shareOf, sortBills, statusFor } from "../lib/bills";
import { searchBills } from "../lib/search";
import { useProfile } from "../state/session";
import { useBills } from "../state/bills";
import { BillList } from "../components/BillList";
import { Loading } from "../components/bits";
import { usePageTitle } from "../lib/usePageTitle";

const FILTERS = [
  { id: "all", label: "All", empty: "No bills yet. Add one to start splitting." },
  { id: "topay", label: "To pay", empty: "Nothing to pay right now." },
  { id: "waiting", label: "Waiting on others", empty: "Everyone has paid you back." },
  { id: "done", label: "Done", empty: "Bills move here once your part is finished." },
] as const;

export function BillsPage() {
  usePageTitle("Bills");
  const { uid } = useProfile();
  const { bills: all, loaded } = useBills();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";

  if (!loaded) return <Loading />;

  const filter = FILTERS.find((f) => f.id === params.get("show")) ?? FILTERS[0];
  const { bills: searched, matches } = searchBills(sortBills(all), q, uid);
  const inFilter = (id: string) => searched.filter((b) => id === "all" || statusFor(b, uid) === id);
  const shown = inFilter(filter.id);
  const shownShare = shown.reduce((sum, b) => sum + shareOf(b, uid), 0);

  const hrefFor = (show: string) => {
    const next = new URLSearchParams(params);
    if (show === "all") next.delete("show");
    else next.set("show", show);
    return `?${next}`;
  };

  return (
    <>
      <header className="page-head">
        <h1>Bills</h1>
        <Link className="button primary" to="/new">
          New bill
        </Link>
      </header>

      <div className="bills-toolbar">
        <nav className="filters" aria-label="Filter bills">
          {FILTERS.map((f) => (
            <Link key={f.id} to={hrefFor(f.id)} aria-current={f.id === filter.id ? "page" : undefined}>
              {f.label} <span className="count">{inFilter(f.id).length}</span>
            </Link>
          ))}
        </nav>
        <label className="search">
          <span className="visually-hidden">Search bills</span>
          <input
            type="search"
            placeholder="Search bills, people, tags, amounts…"
            aria-describedby="search-tips"
            value={q}
            onChange={(e) => {
              const next = new URLSearchParams(params);
              if (e.target.value) next.set("q", e.target.value);
              else next.delete("q");
              setParams(next, { replace: true });
            }}
          />
        </label>
      </div>

      <section className="panel">
        {shown.length ? (
          <>
            <BillList bills={shown} uid={uid} matches={matches} />
            <p className="list-foot">
              {shown.length} {shown.length === 1 ? "bill" : "bills"}, your share {formatCents(shownShare)}
            </p>
          </>
        ) : (
          <p className="empty">{q.trim() ? `No bills match "${q.trim()}".` : filter.empty}</p>
        )}
      </section>
      <p className="page-note" id="search-tips">
        Search tips: <kbd>@sam</kbd> for a person, <kbd>#hawaii</kbd> for a tag, <kbd>$12.50</kbd>, <kbd>&gt;50</kbd> or{" "}
        <kbd>20-40</kbd> for amounts, <kbd>march</kbd> or <kbd>2026</kbd> for dates, and <kbd>"quotes"</kbd> for a
        phrase.
      </p>
    </>
  );
}
