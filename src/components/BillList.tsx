import { Link } from "react-router-dom";
import { formatCents } from "../lib/money";
import { formatBillDate, outstandingCents, shareOf, statusFor } from "../lib/bills";
import type { Bill } from "../lib/types";
import { CategoryDot, SplitBar } from "./bits";

export function BillRow({ bill, uid }: { bill: Bill; uid: string }) {
  const status = statusFor(bill, uid);
  const mine = shareOf(bill, uid);
  const addedBy = bill.createdBy === uid ? "you" : bill.createdByName;

  const amount = {
    topay: { cents: mine, label: "to pay", tone: "owe" },
    waiting: { cents: outstandingCents(bill), label: "still owed", tone: "owed" },
    done: { cents: mine, label: "your share", tone: "" },
  }[status];

  return (
    <li>
      <Link className="bill-row" to={`/bills/${encodeURIComponent(bill.id)}`}>
        <CategoryDot category={bill.category} />
        <span className="bill-row-text">
          <span className="bill-row-title">{bill.title}</span>
          <span className="bill-row-meta">
            {formatBillDate(bill.date)}, added by {addedBy}
            {bill.tags.map((tag) => (
              <span className="tag small" key={tag}>
                {tag}
              </span>
            ))}
          </span>
        </span>
        <span className={`bill-row-amount ${amount.tone}`}>
          <strong>{formatCents(amount.cents)}</strong>
          <span>{amount.label}</span>
        </span>
        <SplitBar bill={bill} />
      </Link>
    </li>
  );
}

export function BillList({ bills, uid }: { bills: Bill[]; uid: string }) {
  return (
    <ul className="bill-list">
      {bills.map((b) => (
        <BillRow key={b.id} bill={b} uid={uid} />
      ))}
    </ul>
  );
}
