import { categoryById } from "../config";
import { formatCents } from "../lib/money";
import { formatBillDate, hasPaid, paidCount } from "../lib/bills";
import type { Bill } from "../lib/types";
import { CategoryDot, SplitBar } from "./bits";

export type ReceiptBill = Pick<
  Bill,
  "title" | "category" | "date" | "createdBy" | "createdByName" | "totalCents" | "participantIds" | "shares" | "paid"
>;

interface Actions {
  onMarkPaid: (uid: string) => void;
  onUndo: (uid: string) => void;
  busy: string | null;
}

/**
 * A bill drawn as a receipt. With `actions`, shows the buttons the viewer may use:
 * mark your own share paid, and, on bills you added, mark or undo anyone's.
 */
export function Receipt({ bill, uid, actions }: { bill: ReceiptBill; uid: string; actions?: Actions }) {
  const cat = categoryById(bill.category);
  const isCreator = bill.createdBy === uid;
  const addedBy = isCreator ? "you" : bill.createdByName;
  const n = bill.participantIds.length;

  return (
    <article className={`receipt${actions ? " has-actions" : ""}`}>
      <header className="receipt-head">
        <p className="receipt-cat">
          <CategoryDot category={cat.id} /> {cat.label}
        </p>
        <h2 className="receipt-title">{bill.title || "Untitled bill"}</h2>
        <p className="receipt-meta">
          {bill.date ? formatBillDate(bill.date) : "No date"}, added by {addedBy}
        </p>
      </header>
      <ul className="receipt-lines">
        {bill.participantIds.map((id) => {
          const share = bill.shares[id];
          const paid = hasPaid(bill, id);
          const allowed = id === uid || isCreator;
          const canMark = actions && !paid && allowed;
          const canUndo = actions && paid && allowed && id !== bill.createdBy;
          return (
            <li className="receipt-line" key={id}>
              <span className="receipt-who">
                {share?.name ?? "Unknown"}
                {id === uid && <span className="you"> (you)</span>}
              </span>
              <span className="receipt-dots" aria-hidden="true" />
              <span className="receipt-amt">{formatCents(share?.amountCents ?? 0)}</span>
              <span className={`receipt-state ${paid ? "is-paid" : "is-unpaid"}`}>{paid ? "Paid" : "Unpaid"}</span>
              {canMark && (
                <button
                  className={`button small${id === uid ? " primary" : ""}`}
                  disabled={actions.busy === id}
                  onClick={() => actions.onMarkPaid(id)}
                >
                  {id === uid ? "I paid my share" : `Mark ${share?.name.split(" ")[0] ?? "it"} paid`}
                </button>
              )}
              {canUndo && (
                <button
                  className="link-button receipt-undo"
                  disabled={actions.busy === id}
                  onClick={() => actions.onUndo(id)}
                >
                  Undo
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <div className="receipt-total">
        <span>Total</span>
        <strong>{formatCents(bill.totalCents)}</strong>
      </div>
      <SplitBar bill={bill} />
      <p className="receipt-foot">
        {paidCount(bill)} of {n} paid
      </p>
    </article>
  );
}
