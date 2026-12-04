import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { formatCents } from "../lib/money";
import { balancesFor, settleUpPlan } from "../lib/balances";
import { markManyPaid } from "../data/bills";
import { describeError } from "../data/errors";
import { useProfile } from "../state/session";
import { useBills } from "../state/bills";
import { useToast } from "../state/toasts";
import { useFriends } from "../state/friends";
import { BillList } from "../components/BillList";
import { Avatar, Loading } from "../components/bits";
import { useConfirm } from "../components/ConfirmDialog";
import { usePageTitle } from "../lib/usePageTitle";
import { balanceText, RequestButton, useFriendRequests, useRemoveFriend } from "./PeoplePage";

export function PersonPage() {
  const { uid: otherId = "" } = useParams();
  const { uid } = useProfile();
  const { bills, loaded } = useBills();
  const { friends, loaded: friendsLoaded, statusOf, incoming, outgoing } = useFriends();
  const toast = useToast();
  const [confirm, dialog] = useConfirm();
  const [removeFriend, removeDialog] = useRemoveFriend();
  const requests = useFriendRequests();
  const [busy, setBusy] = useState(false);
  const friend = friends.find((f) => f.uid === otherId);
  const sent = outgoing.find((r) => r.to.uid === otherId);
  const received = incoming.find((r) => r.from.uid === otherId);
  // A friend, or someone with a request either way, may not share any bills yet.
  const known = friend ?? received?.from ?? sent?.to;
  const person =
    balancesFor(bills, uid).find((p) => p.uid === otherId) ??
    (known && {
      uid: known.uid,
      name: known.displayName,
      username: known.username,
      theyOwe: 0,
      youOwe: 0,
      net: 0,
      bills: [],
      openBills: [],
    });
  usePageTitle(person?.name ?? "Person");

  if (!loaded || !friendsLoaded) return <Loading />;
  if (!person) {
    return (
      <section className="panel narrow">
        <h1>Person not found</h1>
        <p className="empty">They're not on your friends list, and you don't share any bills or friend requests.</p>
        <Link className="button" to="/people">
          Back to people
        </Link>
      </section>
    );
  }

  const first = person.name.split(" ")[0];
  const b = balanceText(person);
  const open = person.openBills.length;
  const others = person.bills.filter((bill) => !person.openBills.includes(bill));

  async function settleUp() {
    const plan = settleUpPlan(bills, uid, otherId);
    const ok = await confirm({
      title: `Settle up with ${first}?`,
      body: (
        <>
          <p>
            This marks {plan.length === 1 ? "the open share" : `all ${plan.length} open shares`} between you paid:
          </p>
          <ul className="dialog-list">
            {person!.youOwe > 0 && <li>You paid {first} {formatCents(person!.youOwe)}</li>}
            {person!.theyOwe > 0 && <li>{first} paid you {formatCents(person!.theyOwe)}</li>}
          </ul>
          <p className="hint">Only do this once the money has actually changed hands.</p>
        </>
      ),
      confirmLabel: "Settle up",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await markManyPaid(plan, (err) => toast(describeError(err), { tone: "error" }));
      toast(`You and ${first} are settled up.`, { tone: "success" });
    } catch (err) {
      toast(describeError(err), { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Link className="back-link" to="/people">
        Back to people
      </Link>
      <section className="person-head">
        <Avatar name={person.name} size="large" />
        <div>
          <h1>{person.name}</h1>
          <p className="person-row-meta">@{person.username}</p>
        </div>
      </section>

      <section className="summary person-summary">
        <p className={`summary-net ${b.tone}`}>{b.text}</p>
        <dl className="summary-figures">
          <div>
            <dt>You owe {first}</dt>
            <dd className="owe">{formatCents(person.youOwe)}</dd>
          </div>
          <div>
            <dt>{first} owes you</dt>
            <dd className="owed">{formatCents(person.theyOwe)}</dd>
          </div>
        </dl>
        <div className="person-actions">
          {open > 0 && (
            <button className="button primary" onClick={settleUp} disabled={busy}>
              {busy ? "Settling up…" : "Settle up"}
            </button>
          )}
          {friend ? (
            <Link className="button" to={`/new?with=${encodeURIComponent(person.uid)}`}>
              New bill with {first}
            </Link>
          ) : (
            <RequestButton
              className={open > 0 ? "button" : "button primary"}
              person={{ uid: person.uid, username: person.username, displayName: person.name }}
            />
          )}
        </div>
        <p className="friend-status">
          {friend ? (
            <>
              {first} is on your friends list.{" "}
              <button className="link-button" onClick={() => void removeFriend(friend)}>
                Remove friend
              </button>
            </>
          ) : statusOf(otherId) === "received" && received ? (
            <>
              {first} sent you a friend request.{" "}
              <button className="link-button" onClick={() => void requests.decline(received)}>
                Decline
              </button>
            </>
          ) : statusOf(otherId) === "sent" && sent ? (
            <>
              You've sent {first} a friend request. Once they accept, you can add bills together.{" "}
              <button className="link-button" onClick={() => void requests.cancel(sent)}>
                Cancel request
              </button>
            </>
          ) : (
            `${first} isn't on your friends list, so you can't add new bills with them.`
          )}
        </p>
      </section>

      <div className="person-grid">
        <section className="panel">
          <header className="panel-head">
            <h2>Open between you</h2>
          </header>
          {open ? (
            <BillList bills={person.openBills} uid={uid} />
          ) : person.bills.length ? (
            <p className="empty">Nothing open. You're all square.</p>
          ) : (
            <p className="empty">No bills together yet.</p>
          )}
        </section>
        {others.length > 0 && (
          <section className="panel">
            <header className="panel-head">
              <h2>Other shared bills</h2>
            </header>
            <BillList bills={others} uid={uid} />
          </section>
        )}
      </div>
      {dialog}
      {removeDialog}
    </>
  );
}
