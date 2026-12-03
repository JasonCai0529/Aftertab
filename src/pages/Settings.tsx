import { useState, type FormEvent } from "react";
import { MAX_NAME_LENGTH } from "../config";
import { changePassword, signOut, updateDisplayName } from "../data/accounts";
import { describeError } from "../data/errors";
import { useProfile, useSession } from "../state/session";
import { useToast } from "../state/toasts";
import { getTheme, setTheme, type Theme } from "../lib/theme";
import { usePageTitle } from "../lib/usePageTitle";

export function Settings() {
  usePageTitle("Settings");
  const profile = useProfile();
  const session = useSession();
  const email = session.status === "signedIn" ? session.user.email : null;

  return (
    <div className="narrow-page settings">
      <header className="page-head">
        <h1>Settings</h1>
      </header>

      <section className="panel">
        <h2>Profile</h2>
        <dl className="facts">
          <div>
            <dt>Username</dt>
            <dd>@{profile.username}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{email}</dd>
          </div>
        </dl>
        <NameForm key={profile.displayName} uid={profile.uid} current={profile.displayName} />
      </section>

      <section className="panel">
        <h2>Appearance</h2>
        <ThemePicker />
      </section>

      <section className="panel">
        <h2>Password</h2>
        <PasswordForm />
      </section>

      <section className="panel">
        <h2>Sign out</h2>
        <p className="hint">Signing out also removes bills saved on this device for offline use.</p>
        <button className="button" onClick={() => void signOut()}>
          Sign out
        </button>
      </section>
    </div>
  );
}

function NameForm({ uid, current }: { uid: string; current: string }) {
  const toast = useToast();
  const [name, setName] = useState(current);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return setError("Enter your name so friends recognize you.");
    if (trimmed === current) return;
    setBusy(true);
    try {
      await updateDisplayName(uid, trimmed);
      toast("Name updated. Friends see it on every bill.", { tone: "success" });
    } catch (err) {
      setError(describeError(err));
      setBusy(false);
    }
  }

  return (
    <form className="inline-form" noValidate onSubmit={submit}>
      <label className="field">
        <span className="field-label">Display name</span>
        <input
          name="displayName"
          autoComplete="name"
          maxLength={MAX_NAME_LENGTH}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError("");
          }}
        />
      </label>
      <p className="form-error" role="alert">
        {error}
      </p>
      <button className="button primary" type="submit" disabled={busy || name.trim() === current}>
        {busy ? "Saving…" : "Save name"}
      </button>
    </form>
  );
}

function ThemePicker() {
  const [theme, setThemeState] = useState<Theme>(getTheme);
  return (
    <div className="segmented" role="radiogroup" aria-label="Theme">
      {(["system", "light", "dark"] as const).map((t) => (
        <label key={t}>
          <input
            type="radio"
            name="theme"
            value={t}
            checked={theme === t}
            onChange={() => {
              setTheme(t);
              setThemeState(t);
            }}
          />
          <span>{t === "system" ? "Match system" : t === "light" ? "Light" : "Dark"}</span>
        </label>
      ))}
    </div>
  );
}

function PasswordForm() {
  const toast = useToast();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const current = String(data.get("current"));
    const next = String(data.get("next"));
    if (!current) return setError("Enter your current password.");
    if (next.length < 8) return setError("Use a new password with at least 8 characters.");
    setBusy(true);
    try {
      await changePassword(current, next);
      form.reset();
      setError("");
      toast("Password changed.", { tone: "success" });
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="inline-form" noValidate onSubmit={submit}>
      <label className="field">
        <span className="field-label">Current password</span>
        <input type="password" name="current" autoComplete="current-password" />
      </label>
      <label className="field">
        <span className="field-label">New password</span>
        <input type="password" name="next" autoComplete="new-password" minLength={8} />
        <span className="hint">At least 8 characters.</span>
      </label>
      <p className="form-error" role="alert">
        {error}
      </p>
      <button className="button" type="submit" disabled={busy}>
        {busy ? "Changing…" : "Change password"}
      </button>
    </form>
  );
}
