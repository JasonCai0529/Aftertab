// Shown when someone is signed in but has no profile yet: their sign-up was interrupted
// (closed tab, lost connection) between creating the login and saving the profile.

import { useState, type FormEvent } from "react";
import type { User } from "firebase/auth";
import { APP_NAME, MAX_NAME_LENGTH } from "../config";
import { USERNAME_PATTERN, createProfile, normalizeUsername, signOut } from "../data/accounts";
import { describeError } from "../data/errors";
import { BrandMark } from "../components/bits";
import { usePageTitle } from "../lib/usePageTitle";

export function FinishSignUp({ user }: { user: User }) {
  usePageTitle("Finish signing up");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const displayName = String(form.get("displayName")).trim();
    const username = normalizeUsername(form.get("username"));
    if (!displayName) return setError("Enter your name so friends recognize you.");
    if (!USERNAME_PATTERN.test(username)) {
      return setError("Usernames are 3 to 20 characters: letters, numbers and underscores.");
    }
    setBusy(true);
    try {
      await createProfile(user, { displayName, username });
      // The session picks up the new profile and shows the app.
    } catch (err) {
      setError(describeError(err));
      setBusy(false);
    }
  }

  return (
    <main className="auth-layout single">
      <section className="auth-card panel">
        <p className="brand">
          <BrandMark />
          <span>{APP_NAME}</span>
        </p>
        <h1 className="finish-title">Finish setting up your account</h1>
        <p className="hint finish-lede">
          You're signed in as {user.email}, but your profile wasn't saved. Pick a name and username to continue.
        </p>
        <form noValidate onSubmit={submit}>
          <label className="field">
            <span className="field-label">Your name</span>
            <input
              name="displayName"
              autoComplete="name"
              maxLength={MAX_NAME_LENGTH}
              defaultValue={user.displayName ?? ""}
              required
            />
          </label>
          <label className="field">
            <span className="field-label">Username</span>
            <span className="prefixed-input">
              <span aria-hidden="true">@</span>
              <input name="username" autoComplete="username" maxLength={21} autoCapitalize="none" spellCheck={false} />
            </span>
            <span className="hint">3 to 20 letters, numbers or underscores.</span>
          </label>
          <p className="form-error" role="alert">
            {error}
          </p>
          <button className="button primary wide" type="submit" disabled={busy}>
            {busy ? "Saving…" : "Continue"}
          </button>
          <button className="link-button" type="button" onClick={() => void signOut()}>
            Sign out instead
          </button>
        </form>
      </section>
    </main>
  );
}
