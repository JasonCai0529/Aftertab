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
          Bills you already share with {first} stay as they are, and you can still settle up. You won't be able to
          add new bills with {first} until you add them again.
        </p>
      ),
      confirmLabel: "Remove friend",
      danger: true,
    });
    if (!ok) return false;
    try {
      await remove(person.uid);
      toast(`${person.displayName} is no longer on your friends list.`, { tone: "success" });
      return true;
    } catch (err) {
      toast(describeError(err), { tone: "error" });
      return false;
    }
  }
  return [removeFriend, dialog] as const;
}

export function useAddFriend() {
  const { add, friends } = useFriends();
  const toast = useToast();
  return async (person: Person) => {
    if (friends.length >= MAX_FRIENDS) {
      toast(`You can have up to ${MAX_FRIENDS} friends. Remove someone first.`, { tone: "error" });
      return;
    }
    try {
      await add(person);
      toast(`${person.displayName} is now on your friends list.`, { tone: "success" });
    } catch (err) {
      toast(describeError(err), { tone: "error" });
    }
  };
}

export function PeoplePage() {
  usePageTitle("People");
  const me = useProfile();
  const { bills, loaded } = useBills();
  const { friends, loaded: friendsLoaded, isFriend } = useFriends();
  const toast = useToast();
  const addFriend = useAddFriend();
  const [removeFriend, dialog] = useRemoveFriend();
  const [adding, setAdding] = useState<string | null>(null);

  if (!loaded || !friendsLoaded) return <Loading />;

  const balances = new Map(balancesFor(bills, me.uid).map((b) => [b.uid, b]));
  // People you share bills with who aren't friends: open balances first.
  const others = [...balances.values()].filter((p) => !isFriend(p.uid));

  async function add(person: Person) {
    setAdding(person.uid);
    await addFriend(person);
    setAdding(null);
  }

  return (
    <>
      <header className="page-head">
        <h1>People</h1>
        <Link className="button primary" to="/new">
          New bill
        </Link>
      </header>

      <div className="people-page">
        <section className="panel add-friend" aria-labelledby="add-friend-title">
          <h2 id="add-friend-title">Add a friend</h2>
          <p className="hint">You can only split bills with friends. Find people by their username.</p>
          <PersonPicker
            id="friend-search"
            label="Find people by username"
            placeholder="Search usernames, like maya"
            debounceMs={200}
            searchKey={friends.map((f) => f.uid).join(",")}
            search={async (q) => (await searchUsers(q)).filter((u) => u.uid !== me.uid)}
            aside={(p) => (isFriend(p.uid) ? "Friend" : "Add")}
            noMatch={(q) => `No one has a username starting "${q.replace(/^@/, "")}".`}
            onPick={(p) => {
              if (isFriend(p.uid)) toast(`${p.displayName} is already your friend.`, { tone: "success" });
              else void add(p);
            }}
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
            <p className="empty">No friends yet. Find someone by username above, then you can split bills with them.</p>
          )}
        </section>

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
                    <button
                      className="button small"
                      disabled={adding === p.uid}
                      aria-label={`Add ${p.name} as a friend`}
                      onClick={() => void add({ uid: p.uid, username: p.username, displayName: p.name })}
                    >
                      Add friend
                    </button>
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
