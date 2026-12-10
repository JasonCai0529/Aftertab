import { Link } from "react-router-dom";
import { formatCents } from "../lib/money";
import { sortBills, statusFor, summarize } from "../lib/bills";
import type { Bill } from "../lib/types";
import { useProfile } from "../state/session";
import { useBills } from "../state/bills";
import { useFriends } from "../state/friends";
import { BillList } from "../components/BillList";
import { CategoryBreakdown } from "../components/CategoryBreakdown";
import { Avatar, Loading } from "../components/bits";
import { balancesFor } from "../lib/balances";
import { balanceText } from "./PeoplePage";
import { usePageTitle } from "../lib/usePageTitle";

const PREVIEW_COUNT = 5;

function headline(net: number) {
  if (net > 0) return { text: `You're owed ${formatCents(net)}`, tone: "owed" };
  if (net < 0) return { text: `You owe ${formatCents(-net)}`, tone: "owe" };
  return { text: "You're all settled up", tone: "" };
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

/** For a new account: the three things to do, ticked off as they happen. */
function GettingStarted() {
  const { friends, incoming } = useFriends();
  const hasFriend = friends.length > 0;
  return (
    <section className="panel getting-started" aria-labelledby="start-title">
      <h2 id="start-title">Get started</h2>
      <ol className="steps">
        <li className={hasFriend ? "is-done" : "is-next"}>
          <span className="step-mark" aria-hidden="true" />
          <span className="step-text">
            <strong>Add a friend</strong>
            {hasFriend ? (
              <span>
                You have {friends.length} {friends.length === 1 ? "friend" : "friends"} to split with.
                <span className="visually-hidden"> Done.</span>
              </span>
            ) : incoming.length > 0 ? (
              <span>Someone has sent you a friend request. Accept it on the People page.</span>
            ) : (
              <span>Bills are split between friends. Find them by username and send a request.</span>
            )}
          </span>
          {!hasFriend && (
            <Link className="button small primary" to="/people">
              {incoming.length > 0 ? "See request" : "Find friends"}
            </Link>
          )}
        </li>
        <li className={hasFriend ? "is-next" : ""}>
          <span className="step-mark" aria-hidden="true" />
          <span className="step-text">
            <strong>Add your first bill</strong>
            <span>Enter the total, pick who was there, and split it evenly or by amount.</span>
          </span>
          {hasFriend && (
            <Link className="button small primary" to="/new">
              New bill
            </Link>
          )}
        </li>
        <li>
          <span className="step-mark" aria-hidden="true" />
          <span className="step-text">
            <strong>Settle up</strong>
            <span>Everyone marks their share paid as the money comes in, and the bill fills in for the group.</span>
          </span>
        </li>
      </ol>
    </section>
  );
}

export function Overview() {
  usePageTitle();
  const { uid, displayName } = useProfile();
  const { bills: all, loaded } = useBills();
  const { loaded: friendsLoaded } = useFriends();
  if (!loaded || !friendsLoaded) return <Loading />;

  const bills = sortBills(all);
  const greeting = <p className="summary-greeting">Hi, {displayName.split(" ")[0]}</p>;

  if (bills.length === 0) {
    return (
      <div className="overview is-empty">
        <section className="summary">
          {greeting}
          <h1 className="summary-net">No bills yet</h1>
          <p className="summary-lede">
            Once you split a bill, this page shows what you owe, what you're owed, and where your money went.
          </p>
        </section>
        <GettingStarted />
      </div>
    );
  }

  const summary = summarize(bills, uid);
  const net = summary.owedToYou - summary.youOwe;
  const head = headline(net);
  // The people you're most out of balance with, biggest first.
  const open = balancesFor(bills, uid)
    .filter((p) => p.net !== 0)
    .sort((a, b) => Math.abs(b.net) - Math.abs(a.net));

  return (
    <div className="overview">
      <section className="summary">
        <div>
          {greeting}
          <h1 className={`summary-net ${head.tone}`}>{head.text}</h1>
        </div>
        <div className="summary-foot">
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
        </div>
        {open.length > 0 && (
          <nav className="summary-people" aria-label="Biggest balances">
            <ul>
              {open.slice(0, 3).map((p) => {
                const b = balanceText(p);
                return (
                  <li key={p.uid}>
                    <Link to={`/people/${encodeURIComponent(p.uid)}`}>
                      <Avatar name={p.name} />
                      <span className={`summary-person-text ${b.tone}`}>{b.text}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            {open.length > 3 && <Link to="/people">All {open.length} balances</Link>}
          </nav>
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

      <section className="panel breakdown-panel" aria-labelledby="breakdown-title">
        <h2 id="breakdown-title">Your share by category</h2>
        <CategoryBreakdown byCategory={summary.byCategory} totalCents={summary.shareTotal} />
      </section>
    </div>
  );
}
