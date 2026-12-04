import { useState } from "react";
import { Link } from "react-router-dom";
import { MAX_FRIENDS } from "../config";
import { formatCents } from "../lib/money";
import { balancesFor, type PersonBalance } from "../lib/balances";
import { searchUsers } from "../data/accounts";
import { describeError } from "../data/errors";
import { useProfile } from "../state/session";
import { useBills } from "../state/bills";
import { useFriends } from "../state/friends";
import { useToast } from "../state/toasts";
import { Avatar, Loading } from "../components/bits";
import { PersonPicker } from "../components/PersonPicker";
import { useConfirm } from "../components/ConfirmDialog";
import { usePageTitle } from "../lib/usePageTitle";
import type { Person } from "../lib/types";
import type { FriendRequest } from "../data/friends";

export function balanceText(p: Pick<PersonBalance, "net" | "name">) {
  const first = p.name.split(" ")[0];
  if (p.net > 0) return { text: `${first} owes you ${formatCents(p.net)}`, tone: "owed" };
  if (p.net < 0) return { text: `You owe ${first} ${formatCents(-p.net)}`, tone: "owe" };
  return { text: "Settled up", tone: "" };
}

/** Asks before removing someone, then removes them. Shared with the person page. */
export function useRemoveFriend() {
  const { remove } = useFriends();
  const toast = useToast();
  const [confirm, dialog] = useConfirm();

  async function removeFriend(person: Pick<Person, "uid" | "displayName">) {
    const first = person.displayName.split(" ")[0];
    const ok = await confirm({
      title: `Remove ${person.displayName} from your friends?`,
      body: (
        <p>
          You'll both come off each other's friends lists. Bills you already share stay as they are, and you can still
          settle up. To add new bills together again, one of you will need to send a new friend request.
        </p>
      ),
      confirmLabel: "Remove friend",
      danger: true,
    });
    if (!ok) return false;
    try {
      await remove(person.uid);
      toast(`You and ${first} are no longer friends.`, { tone: "success" });
      return true;
    } catch (err) {
      toast(describeError(err), { tone: "error" });
      return false;
    }
  }
  return [removeFriend, dialog] as const;
}

/** Sending, accepting, declining and cancelling friend requests, with messages. */
export function useFriendRequests() {
  const { request, accept, withdraw, statusOf, friends, incoming } = useFriends();
  const toast = useToast();

  async function run(work: () => Promise<void>, done: string) {
    try {
      await work();
      toast(done, { tone: "success" });
    } catch (err) {
      toast(describeError(err), { tone: "error" });
    }
  }

  const full = () => {
    if (friends.length < MAX_FRIENDS) return false;
    toast(`You can have up to ${MAX_FRIENDS} friends. Remove someone first.`, { tone: "error" });
    return true;
  };

  return {
    /** Sends a request, or accepts theirs if they've already asked. */
    send(person: Person) {
      const status = statusOf(person.uid);
      if (status === "friend") return toast(`${person.displayName} is already your friend.`, { tone: "success" });
      if (status === "sent")
        return toast(`You've already asked ${person.displayName}. Waiting for them to accept.`, { tone: "success" });
      if (full()) return;
      return run(
        () => request(person),
        status === "received"
          ? `You and ${person.displayName} are now friends.`
          : `Friend request sent to ${person.displayName}.`
      );
    },
    accept(r: FriendRequest) {
      if (full()) return;
      return run(() => accept(r), `You and ${r.from.displayName} are now friends.`);
    },
    decline(r: FriendRequest) {
      return run(() => withdraw(r), `Declined ${r.from.displayName}'s friend request.`);
    },
    cancel(r: FriendRequest) {
      return run(() => withdraw(r), `Cancelled your friend request to ${r.to.displayName}.`);
    },
    requestFrom: (uid: string) => incoming.find((r) => r.from.uid === uid),
  };
}

/** The button for someone who isn't a friend yet: send a request, or accept theirs. */
export function RequestButton({ person, className = "button small" }: { person: Person; className?: string }) {
  const { statusOf } = useFriends();
  const requests = useFriendRequests();
  const [busy, setBusy] = useState(false);
  const status = statusOf(person.uid);
  if (status === "friend") return null;
  if (status === "sent")
    return (
      <button className={className} disabled>
        Request sent
      </button>
    );
  const theirs = status === "received" ? requests.requestFrom(person.uid) : undefined;
  return (
    <button
      className={className}
      disabled={busy}
      aria-label={
        theirs ? `Accept ${person.displayName}'s friend request` : `Send ${person.displayName} a friend request`
      }
      onClick={async () => {
        setBusy(true);
        await (theirs ? requests.accept(theirs) : requests.send(person));
        setBusy(false);
      }}
    >
      {theirs ? "Accept request" : "Add friend"}
    </button>
  );
}

function RequestRow({ request, incoming }: { request: FriendRequest; incoming: boolean }) {
  const requests = useFriendRequests();
  const [busy, setBusy] = useState(false);
  const person = incoming ? request.from : request.to;
  const act = (work: () => Promise<void> | void) => async () => {
    setBusy(true);
    await work();
    setBusy(false);
  };
  return (
    <li className="friend-item">
      <Link className="person-row" to={`/people/${encodeURIComponent(person.uid)}`}>
        <Avatar name={person.displayName} />
        <span className="person-row-text">
          <span className="person-row-name">{person.displayName}</span>
          <span className="person-row-meta">
            @{person.username}
            {request.createdAt && ` · ${incoming ? "asked" : "sent"} ${formatDay(request.createdAt)}`}
          </span>
        </span>
      </Link>
      {incoming ? (
        <span className="request-actions">
          <button
            className="button primary small"
            disabled={busy}
            aria-label={`Accept ${person.displayName}'s friend request`}
            onClick={act(() => requests.accept(request))}
          >
            Accept
          </button>
          <button
            className="button small"
            disabled={busy}
            aria-label={`Decline ${person.displayName}'s friend request`}
            onClick={act(() => requests.decline(request))}
          >
            Decline
          </button>
        </span>
      ) : (
        <button
          className="button small"
          disabled={busy}
          aria-label={`Cancel friend request to ${person.displayName}`}
          onClick={act(() => requests.cancel(request))}
        >
          Cancel
        </button>
      )}
    </li>
  );
}

function formatDay(d: Date) {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

const ASIDE = { friend: "Friend", sent: "Requested", received: "Accept request", none: "Add" } as const;

export function PeoplePage() {
  usePageTitle("People");
  const me = useProfile();
  const { bills, loaded } = useBills();
  const { friends, loaded: friendsLoaded, isFriend, statusOf, incoming, outgoing } = useFriends();
  const toast = useToast();
  const requests = useFriendRequests();
  const [removeFriend, dialog] = useRemoveFriend();

  if (!loaded || !friendsLoaded) return <Loading />;

  const balances = new Map(balancesFor(bills, me.uid).map((b) => [b.uid, b]));
  // People you share bills with who aren't friends: open balances first.
  const others = [...balances.values()].filter((p) => !isFriend(p.uid));

  return (
    <>
      <header className="page-head">
        <h1>People</h1>
        <Link className="button primary" to="/new">
          New bill
        </Link>
      </header>

      <div className="people-page">
        {incoming.length > 0 && (
          <section className="panel requests-panel" aria-labelledby="requests-title">
            <header className="panel-head">
              <h2 id="requests-title">
                Friend requests <span className="count">{incoming.length}</span>
              </h2>
            </header>
            <ul className="people-list">
              {incoming.map((r) => (
                <RequestRow key={r.id} request={r} incoming />
              ))}
            </ul>
          </section>
        )}

        <section className="panel add-friend" aria-labelledby="add-friend-title">
          <h2 id="add-friend-title">Add a friend</h2>
          <p className="hint">
            Find people by username and send them a friend request. Once they accept, you can split bills with each
            other.
          </p>
          <PersonPicker
            id="friend-search"
            label="Find people by username"
            placeholder="Search usernames, like maya"
            debounceMs={200}
            searchKey={`${friends.map((f) => f.uid).join(",")}|${incoming.length}|${outgoing.length}`}
            search={async (q) => (await searchUsers(q)).filter((u) => u.uid !== me.uid)}
            aside={(p) => ASIDE[statusOf(p.uid)]}
            noMatch={(q) => `No one has a username starting "${q.replace(/^@/, "")}".`}
            onPick={(p) => void requests.send(p)}
            onError={(err) => toast(describeError(err), { tone: "error" })}
          />
        </section>

        <section className="panel" aria-labelledby="friends-title">
          <header className="panel-head">
            <h2 id="friends-title">
              Friends <span className="count">{friends.length}</span>
            </h2>
          </header>
          {friends.length ? (
            <ul className="people-list">
              {friends.map((f) => {
                const balance = balances.get(f.uid);
                const b = balance && balanceText(balance);
                const shared = balance?.bills.length ?? 0;
                return (
                  <li key={f.uid} className="friend-item">
                    <Link className="person-row" to={`/people/${encodeURIComponent(f.uid)}`}>
                      <Avatar name={f.displayName} />
                      <span className="person-row-text">
                        <span className="person-row-name">{f.displayName}</span>
                        <span className="person-row-meta">
                          @{f.username}
                          {shared > 0 && ` · ${shared} shared ${shared === 1 ? "bill" : "bills"}`}
                        </span>
                      </span>
                      <span className={`person-row-balance ${b?.tone ?? ""}`}>{b ? b.text : "No bills yet"}</span>
                    </Link>
                    <button
                      className="icon-button"
                      aria-label={`Remove ${f.displayName} from friends`}
                      title="Remove friend"
                      onClick={() => void removeFriend(f)}
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="empty">
              No friends yet. Send someone a request above; once they accept, you can split bills with them.
            </p>
          )}
        </section>

        {outgoing.length > 0 && (
          <section className="panel" aria-labelledby="sent-title">
            <header className="panel-head">
              <h2 id="sent-title">
                Sent requests <span className="count">{outgoing.length}</span>
              </h2>
            </header>
            <p className="hint">Waiting for them to accept.</p>
            <ul className="people-list">
              {outgoing.map((r) => (
                <RequestRow key={r.id} request={r} incoming={false} />
              ))}
            </ul>
          </section>
        )}

        {others.length > 0 && (
          <section className="panel" aria-labelledby="others-title">
            <header className="panel-head">
              <h2 id="others-title">Others you've split with</h2>
            </header>
            <p className="hint">Add them as friends to start new bills with them.</p>
            <ul className="people-list">
              {others.map((p) => {
                const b = balanceText(p);
                return (
                  <li key={p.uid} className="friend-item">
                    <Link className="person-row" to={`/people/${encodeURIComponent(p.uid)}`}>
                      <Avatar name={p.name} />
                      <span className="person-row-text">
                        <span className="person-row-name">{p.name}</span>
                        <span className="person-row-meta">
                          @{p.username} · {p.bills.length} shared {p.bills.length === 1 ? "bill" : "bills"}
                        </span>
                      </span>
                      <span className={`person-row-balance ${b.tone}`}>{b.text}</span>
                    </Link>
                    <RequestButton person={{ uid: p.uid, username: p.username, displayName: p.name }} />
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>

      {balances.size > 0 && (
        <p className="page-note">Balances only count bills one of you added: that's who the money is paid back to.</p>
      )}
      {dialog}
    </>
  );
}
