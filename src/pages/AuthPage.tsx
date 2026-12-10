import { useRef, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { APP_NAME, MAX_NAME_LENGTH } from "../config";
import {
  USERNAME_PATTERN,
  createAccount,
  normalizeUsername,
  sendPasswordReset,
  signIn,
} from "../data/accounts";
import { describeError } from "../data/errors";
import { setCreatingAccount, useSession } from "../state/session";
import { useToast } from "../state/toasts";
import { BrandMark } from "../components/bits";
import { Receipt, type ReceiptBill } from "../components/Receipt";
import { usePageTitle } from "../lib/usePageTitle";
import { useFitScale } from "../lib/useFitScale";

// Illustration only: what a bill looks like in the app.
const SAMPLE: ReceiptBill = {
  title: "Friday dinner",
  category: "food",
  date: "2026-03-14",
  createdBy: "maya",
  createdByName: "Maya",
  totalCents: 8640,
  participantIds: ["maya", "theo", "priya", "sam"],
  shares: {
    maya: { name: "Maya", username: "maya", amountCents: 2160 },
    theo: { name: "Theo", username: "theo", amountCents: 2160 },
    priya: { name: "Priya", username: "priya", amountCents: 2160 },
    sam: { name: "Sam", username: "sam", amountCents: 2160 },
  },
  paid: { maya: null, theo: null },
};

type Tab = "signin" | "signup";

/** Only follow `next` to a page inside this app. */
function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export function AuthPage() {
  const session = useSession();
  const location = useLocation();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>(location.hash === "#signup" ? "signup" : "signin");
  const [creating, setCreating] = useState(false);
  usePageTitle(tab === "signin" ? "Sign in" : "Create account");
  const sample = useFitScale<HTMLDivElement, HTMLDivElement>();

  if (session.status === "signedIn" && !creating) {
    return <Navigate to={safeNext(params.get("next"))} replace />;
  }

  return (
    <main className="auth-layout">
      <section className="auth-stage">
        <p className="brand">
          <BrandMark />
          <span>{APP_NAME}</span>
        </p>
        <h1>Add the bill once. Everyone sees their share.</h1>
        <p className="lede">
          Record a shared expense, split it evenly or by the amount each person had, and watch it fill in as people
          pay you back.
        </p>
        <div className="sample" aria-hidden="true" ref={sample.box}>
          <div className="sample-fit" ref={sample.content}>
            <Receipt bill={SAMPLE} uid="" />
          </div>
        </div>
      </section>

      <div className="auth-side">
        <section className="auth-card">
          <div className="tabs" role="tablist" aria-label="Account">
            {(["signin", "signup"] as const).map((t) => (
              <button
                key={t}
                role="tab"
                id={`tab-${t}`}
                aria-selected={tab === t}
                aria-controls={`${t}-form`}
                tabIndex={tab === t ? 0 : -1}
                onClick={() => setTab(t)}
              >
                {t === "signin" ? "Sign in" : "Create account"}
              </button>
            ))}
          </div>
          {tab === "signin" ? (
            <SignInForm />
          ) : (
            <SignUpForm
              onStart={() => setCreating(true)}
              onDone={() => setCreating(false)}
            />
          )}
        </section>
      </div>
    </main>
  );
}

function SignInForm() {
  const toast = useToast();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    if (!email || !password) return setError("Enter your email and password.");
    setBusy(true);
    try {
      await signIn(email, password);
    } catch (err) {
      setError(describeError(err));
      setBusy(false);
    }
  }

  async function forgot() {
    const email = emailRef.current?.value.trim();
    if (!email) {
      setError("Enter your email above, then choose Forgot password again.");
      emailRef.current?.focus();
      return;
    }
    try {
      await sendPasswordReset(email);
      toast(`If ${email} has an account, a reset link is on its way.`, { tone: "success" });
    } catch (err) {
      setError(describeError(err));
    }
  }

  return (
    <form id="signin-form" role="tabpanel" aria-labelledby="tab-signin" noValidate onSubmit={submit}>
      <label className="field">
        <span className="field-label">Email</span>
        <input ref={emailRef} type="email" name="email" autoComplete="email" required autoFocus />
      </label>
      <label className="field">
        <span className="field-label">Password</span>
        <input type="password" name="password" autoComplete="current-password" required />
      </label>
      <p className="form-error" role="alert">
        {error}
      </p>
      <button className="button primary wide" type="submit" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
      <button className="link-button" type="button" onClick={forgot}>
        Forgot password?
      </button>
    </form>
  );
}

function SignUpForm({ onStart, onDone }: { onStart: () => void; onDone: () => void }) {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState("");
  const normalized = normalizeUsername(username);
  const usernameOff = Boolean(normalized) && !USERNAME_PATTERN.test(normalized);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const displayName = String(form.get("displayName")).trim();
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));

    const problem = !displayName
      ? "Enter your name so friends recognize you."
      : !USERNAME_PATTERN.test(normalized)
        ? "Usernames are 3 to 20 characters: letters, numbers and underscores."
        : !email
          ? "Enter your email address."
          : password.length < 8
            ? "Use a password with at least 8 characters."
            : null;
    if (problem) return setError(problem);

    setBusy(true);
    onStart();
    setCreatingAccount(true);
    try {
      await createAccount({ displayName, username: normalized, email, password });
      setCreatingAccount(false);
      onDone();
      navigate("/", { replace: true });
    } catch (err) {
      setCreatingAccount(false);
      onDone();
      setError(describeError(err));
      setBusy(false);
    }
  }

  return (
    <form id="signup-form" role="tabpanel" aria-labelledby="tab-signup" noValidate onSubmit={submit}>
      <label className="field">
        <span className="field-label">Your name</span>
        <input name="displayName" autoComplete="name" maxLength={MAX_NAME_LENGTH} required autoFocus />
      </label>
      <label className="field">
        <span className="field-label">Username</span>
        <span className="prefixed-input">
          <span aria-hidden="true">@</span>
          <input
            name="username"
            autoComplete="username"
            maxLength={21}
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby="username-hint"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </span>
        <span className={`hint${usernameOff ? " is-off" : ""}`} id="username-hint">
          Friends add you to bills with this. 3 to 20 letters, numbers or underscores.
        </span>
      </label>
      <label className="field">
        <span className="field-label">Email</span>
        <input type="email" name="email" autoComplete="email" required />
      </label>
      <label className="field">
        <span className="field-label">Password</span>
        <input
          type="password"
          name="password"
          autoComplete="new-password"
          minLength={8}
          aria-describedby="password-hint"
          required
        />
        <span className="hint" id="password-hint">
          At least 8 characters.
        </span>
      </label>
      <p className="form-error" role="alert">
        {error}
      </p>
      <button className="button primary wide" type="submit" disabled={busy}>
        {busy ? "Creating account…" : "Create account"}
      </button>
    </form>
  );
}
