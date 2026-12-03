import { Link } from "react-router-dom";
import { formatCents } from "../lib/money";
import { balancesFor, type PersonBalance } from "../lib/balances";
import { useProfile } from "../state/session";
import { useBills } from "../state/bills";
import { Avatar, Loading } from "../components/bits";
import { usePageTitle } from "../lib/usePageTitle";

export function balanceText(p: Pick<PersonBalance, "net" | "name">) {
  const first = p.name.split(" ")[0];
  if (p.net > 0) return { text: `${first} owes you ${formatCents(p.net)}`, tone: "owed" };
  if (p.net < 0) return { text: `You owe ${first} ${formatCents(-p.net)}`, tone: "owe" };
  return { text: "Settled up", tone: "" };
}

export function PeoplePage() {
  usePageTitle("People");
  const { uid } = useProfile();
  const { bills, loaded } = useBills();
  if (!loaded) return <Loading />;

  const people = balancesFor(bills, uid);

  return (
    <>
      <header className="page-head">
        <h1>People</h1>
        <Link className="button primary" to="/new">
          New bill
        </Link>
      </header>
      <section className="panel">
        {people.length ? (
          <ul className="people-list">
            {people.map((p) => {
              const b = balanceText(p);
              return (
                <li key={p.uid}>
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
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="empty">People you split bills with show up here, with what you owe each other.</p>
        )}
      </section>
      {people.length > 0 && (
        <p className="page-note">
          Balances only count bills one of you added: that's who the money is paid back to.
        </p>
      )}
    </>
  );
}
