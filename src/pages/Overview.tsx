import { Link } from "react-router-dom";
import { formatCents } from "../lib/money";
import { sortBills, statusFor, summarize } from "../lib/bills";
import type { Bill } from "../lib/types";
import { useProfile } from "../state/session";
import { useBills } from "../state/bills";
import { BillList } from "../components/BillList";
import { CategoryBreakdown } from "../components/CategoryBreakdown";
import { Loading } from "../components/bits";
import { usePageTitle } from "../lib/usePageTitle";

const PREVIEW_COUNT = 5;

function headline(net: number, hasBills: boolean) {
  if (net > 0) return { text: `You're owed ${formatCents(net)}`, tone: "owed" };
  if (net < 0) return { text: `You owe ${formatCents(-net)}`, tone: "owe" };
  return { text: hasBills ? "You're all settled up" : "No bills yet", tone: "" };
}

function ListPanel({
  title,
  bills,
  uid,
  filter,
  empty,
}: {
  title: string;
  bills: Bill[];
  uid: string;
  filter: string;
  empty: string;
}) {
  return (
    <section className="panel">
      <header className="panel-head">
        <h2>
          {title} {bills.length > 0 && <span className="count">{bills.length}</span>}
        </h2>
        {bills.length > PREVIEW_COUNT && <Link to={`/bills?show=${filter}`}>See all {bills.length}</Link>}
      </header>
      {bills.length ? (
        <BillList bills={bills.slice(0, PREVIEW_COUNT)} uid={uid} />
      ) : (
        <p className="empty">{empty}</p>
      )}
    </section>
  );
}

export function Overview() {
  usePageTitle();
  const { uid, displayName } = useProfile();
  const { bills: all, loaded } = useBills();
  if (!loaded) return <Loading />;

  const bills = sortBills(all);
  const summary = summarize(bills, uid);
  const net = summary.owedToYou - summary.youOwe;
  const head = headline(net, bills.length > 0);

  return (
    <>
      <div className="overview">
        <section className="summary">
          <p className="summary-greeting">Hi, {displayName.split(" ")[0]}</p>
          <h1 className={`summary-net ${head.tone}`}>{head.text}</h1>
          {summary.youOwe + summary.owedToYou > 0 && (
            <div className="scale" aria-hidden="true">
              <span className="scale-owe" style={{ flexGrow: summary.youOwe }} />
              <span className="scale-owed" style={{ flexGrow: summary.owedToYou }} />
            </div>
          )}
          <dl className="summary-figures">
            <div>
              <dt>You owe</dt>
              <dd className="owe">{formatCents(summary.youOwe)}</dd>
            </div>
            <div>
              <dt>Owed to you</dt>
              <dd className="owed">{formatCents(summary.owedToYou)}</dd>
            </div>
          </dl>
          {bills.length === 0 && (
            <Link className="button primary" to="/new">
              Add your first bill
            </Link>
          )}
        </section>

        <div className="overview-grid">
          <ListPanel
            title="To pay"
            bills={bills.filter((b) => statusFor(b, uid) === "topay")}
            uid={uid}
            filter="topay"
            empty="Nothing to pay. When someone adds you to a bill, it shows up here."
          />
          <ListPanel
            title="Waiting on others"
            bills={bills.filter((b) => statusFor(b, uid) === "waiting")}
            uid={uid}
            filter="waiting"
            empty="Bills you add stay here until everyone has paid."
          />
        </div>
        <section className="breakdown-panel" aria-labelledby="breakdown-title">
          <h2 id="breakdown-title">Your share by category</h2>
          <CategoryBreakdown byCategory={summary.byCategory} totalCents={summary.shareTotal} />
        </section>
      </div>
    </>
  );
}
