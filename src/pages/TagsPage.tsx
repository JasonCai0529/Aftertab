import { Link, useParams } from "react-router-dom";
import { formatCents } from "../lib/money";
import { formatBillDate, summarize } from "../lib/bills";
import { tagGroups, tagHref, type TagGroup } from "../lib/tags";
import { useProfile } from "../state/session";
import { useBills } from "../state/bills";
import { BillList } from "../components/BillList";
import { CategoryDonut } from "../components/Donut";
import { Loading } from "../components/bits";
import { usePageTitle } from "../lib/usePageTitle";

function dateRange(g: Pick<TagGroup, "from" | "to">) {
  return g.from === g.to ? formatBillDate(g.from) : `${formatBillDate(g.from)} to ${formatBillDate(g.to)}`;
}

export function TagsPage() {
  usePageTitle("Tags");
  const { uid } = useProfile();
  const { bills, loaded } = useBills();
  if (!loaded) return <Loading />;

  const groups = tagGroups(bills);

  return (
    <>
      <header className="page-head">
        <h1>Tags</h1>
        <Link className="button primary" to="/new">
          New bill
        </Link>
      </header>
      <section className="panel">
        {groups.length ? (
          <ul className="people-list tag-groups">
            {groups.map((g) => {
              const mine = summarize(g.bills, uid).shareTotal;
              return (
                <li key={g.key}>
                  <Link className="person-row" to={tagHref(g.label)}>
                    <span className="tag-mark" aria-hidden="true">
                      #
                    </span>
                    <span className="person-row-text">
                      <span className="person-row-name">{g.label}</span>
                      <span className="person-row-meta">
                        {g.bills.length} {g.bills.length === 1 ? "bill" : "bills"} · {dateRange(g)}
                      </span>
                    </span>
                    <span className="tag-group-amount">
                      <strong>{formatCents(g.totalCents)}</strong>
                      <span>your share {formatCents(mine)}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="empty">
            Tags group bills together, like "Hawaii trip" or "Chicago day tour". Add one when you add or edit a bill,
            and it shows up here with everything spent under it.
          </p>
        )}
      </section>
    </>
  );
}

export function TagPage() {
  const { tag: key = "" } = useParams();
  const { uid } = useProfile();
  const { bills, loaded } = useBills();
  const group = tagGroups(bills).find((g) => g.key === key);
  usePageTitle(group ? `#${group.label}` : "Tag");

  if (!loaded) return <Loading />;
  if (!group) {
    return (
      <section className="panel narrow">
        <h1>No bills with this tag</h1>
        <p className="empty">None of your bills are tagged "{key}" right now.</p>
        <Link className="button" to="/tags">
          Back to tags
        </Link>
      </section>
    );
  }

  const summary = summarize(group.bills, uid);
  const net = summary.owedToYou - summary.youOwe;

  return (
    <>
      <Link className="back-link" to="/tags">
        Back to tags
      </Link>
      <header className="page-head tag-head">
        <h1>
          <span className="tag-mark" aria-hidden="true">
            #
          </span>
          {group.label}
        </h1>
        <Link className="button primary" to={`/new?tag=${encodeURIComponent(group.label)}`}>
          Add a bill to this tag
        </Link>
      </header>

      <section className="summary tag-summary">
        <p className="summary-greeting">
          {group.bills.length} {group.bills.length === 1 ? "bill" : "bills"} · {dateRange(group)}
        </p>
        <dl className="summary-figures">
          <div>
            <dt>Spent by everyone</dt>
            <dd>{formatCents(group.totalCents)}</dd>
          </div>
          <div>
            <dt>Your share</dt>
            <dd>{formatCents(summary.shareTotal)}</dd>
          </div>
          <div>
            <dt>{net < 0 ? "You still owe" : "Still owed to you"}</dt>
            <dd className={net < 0 ? "owe" : net > 0 ? "owed" : ""}>{formatCents(Math.abs(net))}</dd>
          </div>
        </dl>
      </section>

      <div className="person-grid tag-grid">
        <section className="panel">
          <header className="panel-head">
            <h2>Bills</h2>
          </header>
          <BillList bills={group.bills} uid={uid} />
        </section>
        <section className="panel chart-panel">
          <header className="panel-head">
            <h2>Your share by category</h2>
          </header>
          <CategoryDonut byCategory={summary.byCategory} totalCents={summary.shareTotal} />
        </section>
      </div>
    </>
  );
}
