import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { deleteBill, markPaid, markUnpaid } from "../data/bills";
import { describeError } from "../data/errors";
import { useProfile } from "../state/session";
import { useBills } from "../state/bills";
import { useToast } from "../state/toasts";
import { Receipt } from "../components/Receipt";
import { CategoryDot, Loading } from "../components/bits";
import { useConfirm } from "../components/ConfirmDialog";
import { usePageTitle } from "../lib/usePageTitle";
import { formatCents } from "../lib/money";
import { formatBillDate, hasPaid, nextToPay, shareOf } from "../lib/bills";
import type { Bill } from "../lib/types";

export function BillDetail() {
  const { id = "" } = useParams();
  const { uid } = useProfile();
  const { bills, loaded } = useBills();
  const toast = useToast();
  const navigate = useNavigate();
  const [confirm, dialog] = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  const bill = bills.find((b) => b.id === id);
  usePageTitle(bill?.title ?? "Bill");

  if (!loaded) return <Loading message="Loading bill…" />;
  if (!bill) {
    return (
      <section className="panel narrow">
        <h1>Bill not found</h1>
        <p className="empty">It may have been deleted, or you're not part of it.</p>
        <Link className="button" to="/bills">
          Back to bills
        </Link>
      </section>
    );
  }

  const isCreator = bill.createdBy === uid;
  const { next, remaining } = nextToPay(bills, uid, bill.id);
  // Once your part here is done, moving on is the main thing left to do.
  const doneHere = isCreator || hasPaid(bill, uid);
  const lateError = (err: unknown) => toast(describeError(err), { tone: "error" });
  const nameOf = (who: string) => (who === uid ? "Your share" : `${bill.shares[who]?.name ?? "Their"}'s share`);

  async function run(who: string, action: () => Promise<void>, done: string, undo?: () => void) {
    setBusy(who);
    try {
      await action();
      toast(done, { tone: "success", action: undo && { label: "Undo", onClick: undo } });
    } catch (err) {
      lateError(err);
    } finally {
      setBusy(null);
    }
  }

  const onMarkPaid = (who: string) =>
    run(who, () => markPaid(bill.id, who, lateError), `${nameOf(who)} is marked paid.`, () =>
      void markUnpaid(bill.id, who, lateError).catch(lateError)
    );

  const onUndo = async (who: string) => {
    const ok = await confirm({
      title: `Mark ${who === uid ? "your share" : (bill.shares[who]?.name ?? "this share")} unpaid?`,
      body: <p>Use this if a payment was marked by mistake.</p>,
      confirmLabel: "Mark unpaid",
    });
    if (ok) await run(who, () => markUnpaid(bill.id, who, lateError), `${nameOf(who)} is unpaid again.`);
  };

  const onDelete = async () => {
    const ok = await confirm({
      title: `Delete "${bill.title}"?`,
      body: (
        <p>
          It disappears for everyone on it, including the {formatCents(bill.totalCents)} total and who has paid. This
          can't be undone.
        </p>
      ),
      confirmLabel: "Delete bill",
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteBill(bill.id, lateError);
      toast("Bill deleted.", { tone: "success" });
      navigate("/bills", { replace: true });
    } catch (err) {
      lateError(err);
    }
  };

  return (
    <div className="detail">
      <Link className="back-link" to="/bills">
        Back to bills
      </Link>
      <Receipt bill={bill} uid={uid} actions={{ onMarkPaid, onUndo, busy }} linkTags />
      <p className="detail-note">
        {isCreator
          ? "Pay each other however you like. Mark shares paid as the money comes in."
          : `Pay ${bill.createdByName} however you two usually do, then mark your share paid.`}
      </p>
      {isCreator && (
        <div className="detail-actions">
          <Link className="button small" to={`/bills/${encodeURIComponent(bill.id)}/edit`}>
            Edit details
          </Link>
          <button className="button danger-link" onClick={onDelete}>
            Delete bill
          </button>
        </div>
      )}
      {next ? (
        <NextBill bill={next} uid={uid} remaining={remaining} emphasis={doneHere} />
      ) : (
        !isCreator &&
        doneHere && (
          <p className="next-done" role="status">
            That's everything paid. <Link to="/">Back to overview</Link>
          </p>
        )
      )}
      {dialog}
    </div>
  );
}

/** A link to the next bill you still owe on. */
function NextBill({ bill, uid, remaining, emphasis }: { bill: Bill; uid: string; remaining: number; emphasis: boolean }) {
  return (
    <nav className={`next-bill${emphasis ? " is-primary" : ""}`} aria-label="Next bill to pay">
      <Link to={`/bills/${encodeURIComponent(bill.id)}`} className="next-bill-link">
        <span className="next-bill-label">
          Next to pay{remaining > 1 ? ` · ${remaining} bills left` : ""}
        </span>
        <span className="next-bill-main">
          <CategoryDot category={bill.category} />
          <span className="next-bill-title">{bill.title}</span>
          <strong className="next-bill-amount">{formatCents(shareOf(bill, uid))}</strong>
          <span className="next-bill-arrow" aria-hidden="true">
            →
          </span>
        </span>
        <span className="next-bill-meta">
          {formatBillDate(bill.date)}, added by {bill.createdByName}
        </span>
      </Link>
    </nav>
  );
}
