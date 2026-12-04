import { useMemo, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { isValidISODate, todayISO } from "../lib/bills";
import { tagSuggestions } from "../lib/tags";
import { updateBillDetails } from "../data/bills";
import { describeError } from "../data/errors";
import { useProfile } from "../state/session";
import { useBills } from "../state/bills";
import { useToast } from "../state/toasts";
import { Loading } from "../components/bits";
import { CategoryField, DateField, TagsField, TitleField, detailsProblem, type Details } from "../components/BillFields";
import { usePageTitle } from "../lib/usePageTitle";
import type { Bill } from "../lib/types";

export function EditBill() {
  usePageTitle("Edit bill");
  const { id = "" } = useParams();
  const { uid } = useProfile();
  const { bills, loaded } = useBills();
  const bill = bills.find((b) => b.id === id);

  if (!loaded) return <Loading message="Loading bill…" />;
  // Only the person who added a bill can edit it.
  if (!bill || bill.createdBy !== uid) return <Navigate to={`/bills/${encodeURIComponent(id)}`} replace />;
  return <EditForm bill={bill} bills={bills} />;
}

function EditForm({ bill, bills }: { bill: Bill; bills: Bill[] }) {
  const toast = useToast();
  const navigate = useNavigate();
  const today = todayISO();
  const [details, setDetails] = useState<Details>({ title: bill.title, date: bill.date, category: bill.category });
  const [tags, setTags] = useState<string[]>(bill.tags);
  const knownTags = useMemo(() => tagSuggestions(bills), [bills]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const back = `/bills/${encodeURIComponent(bill.id)}`;

  const set = (patch: Partial<Details>) => {
    setDetails((d) => ({ ...d, ...patch }));
    setError("");
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem = detailsProblem(details, today) ?? (isValidISODate(details.date) ? null : "Pick a valid date.");
    if (problem) return setError(problem);
    setBusy(true);
    try {
      await updateBillDetails(
        bill.id,
        { ...details, title: details.title.trim(), tags },
        (err) => toast(describeError(err), { tone: "error" })
      );
      toast("Bill updated.", { tone: "success" });
      navigate(back, { replace: true });
    } catch (err) {
      setError(describeError(err));
      setBusy(false);
    }
  }

  return (
    <div className="narrow-page">
      <header className="page-head">
        <h1>Edit bill</h1>
        <Link to={back}>Cancel</Link>
      </header>
      <form className="panel bill-form" noValidate onSubmit={submit}>
        <TitleField value={details.title} onChange={(title) => set({ title })} />
        <DateField value={details.date} max={today} onChange={(date) => set({ date })} />
        <CategoryField value={details.category} onChange={(category) => set({ category })} />
        <TagsField
          value={tags}
          suggestions={knownTags}
          onChange={(next) => {
            setTags(next);
            setError("");
          }}
        />
        <p className="hint form-note">
          Amounts and people can't change once a bill is added, so nobody's share shifts after the fact. To change
          them, delete this bill and add a new one.
        </p>
        <p className="form-error" role="alert">
          {error}
        </p>
        <button className="button primary wide" type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save changes"}
        </button>
      </form>
    </div>
  );
}
