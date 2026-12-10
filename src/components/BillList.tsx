import { Link } from "react-router-dom";
import { formatCents } from "../lib/money";
import { outstandingCents, paidCount, shareOf, statusFor } from "../lib/bills";
import { tagKey } from "../lib/tags";
import { highlight, type BillMatch, type HitKind } from "../lib/search";
import type { Bill } from "../lib/types";
import { DateTile, SplitBar } from "./bits";

// What the row already shows doesn't need repeating under "Matched".
const SHOWN_IN_ROW: HitKind[] = ["title", "tag", "date"];

function Title({ title, match }: { title: string; match?: BillMatch }) {
  if (!match?.titleTerms.length) return <>{title}</>;
  return (
    <>
      {highlight(title, match.titleTerms).map((part, i) => (part.hit ? <mark key={i}>{part.text}</mark> : part.text))}
    </>
  );
}

export function BillRow({
  bill,
  uid,
  match,
  hideTag,
}: {
  bill: Bill;
  uid: string;
  match?: BillMatch;
  /** A tag not worth repeating on every row, like the one whose page this is. */
  hideTag?: string;
}) {
  const status = statusFor(bill, uid);
  const mine = shareOf(bill, uid);
  const addedBy = bill.createdBy === uid ? "you" : bill.createdByName;

  const amount = {
    topay: { cents: mine, label: "to pay", tone: "owe" },
    waiting: { cents: outstandingCents(bill), label: "still owed", tone: "owed" },
    done: { cents: mine, label: "your share", tone: "" },
  }[status];

  const why = (match?.hits ?? []).filter((h) => !SHOWN_IN_ROW.includes(h.kind)).map((h) => h.text);

  return (
    <li>
      <Link className="bill-row" to={`/bills/${encodeURIComponent(bill.id)}`}>
        <DateTile date={bill.date} category={bill.category} />
        <span className="bill-row-text">
          <span className="bill-row-title">
            <Title title={bill.title} match={match} />
          </span>
          <span className="bill-row-meta">
            <span>Added by {addedBy}</span>
            {bill.tags.filter((tag) => tagKey(tag) !== hideTag).map((tag) => (
              <span className={`tag small${match?.tags.includes(tag) ? " is-hit" : ""}`} key={tag}>
                {tag}
              </span>
            ))}
          </span>
          {why.length > 0 && <span className="bill-row-why">Matched {why.join(", ")}</span>}
        </span>
        <span className={`bill-row-amount ${amount.tone}`}>
          <strong>{formatCents(amount.cents)}</strong>
          <span>{amount.label}</span>
        </span>
        <span className="bill-row-split">
          <SplitBar bill={bill} />
          <span className="bill-row-count" aria-hidden="true">
            {paidCount(bill)}/{bill.participantIds.length} paid
          </span>
        </span>
      </Link>
    </li>
  );
}

export function BillList({
  bills,
  uid,
  matches,
  hideTag,
}: {
  bills: Bill[];
  uid: string;
  matches?: Map<string, BillMatch>;
  hideTag?: string;
}) {
  return (
    <ul className="bill-list">
      {bills.map((b) => (
        <BillRow key={b.id} bill={b} uid={uid} match={matches?.get(b.id)} hideTag={hideTag} />
      ))}
    </ul>
  );
}
