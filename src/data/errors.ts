/** An error whose message is already written for the person using the app. */
export class AppError extends Error {}

const MESSAGES: Record<string, string> = {
  "auth/invalid-credential": "That email and password don't match an account.",
  // Same message whether or not the email exists, so sign-in doesn't reveal who has an account.
  "auth/wrong-password": "That email and password don't match an account.",
  "auth/user-not-found": "That email and password don't match an account.",
  "auth/invalid-email": "Enter a valid email address.",
  "auth/missing-email": "Enter your email address.",
  "auth/missing-password": "Enter your password.",
  "auth/email-already-in-use": "An account with that email already exists. Sign in instead.",
  "auth/weak-password": "Use a password with at least 8 characters.",
  "auth/too-many-requests": "Too many attempts. Wait a minute and try again.",
  "auth/requires-recent-login": "For your security, sign out and back in, then try again.",
  "auth/network-request-failed": "Can't reach the server. Check your connection and try again.",
  "permission-denied": "You don't have access to do that.",
  "not-found": "That bill no longer exists.",
  unavailable: "Can't reach the server. Check your connection and try again.",
};

export function describeError(err: unknown): string {
  if (err instanceof AppError) return err.message;
  console.error(err);
  const code = (err as { code?: string } | null)?.code;
  return (code && MESSAGES[code]) || "Something went wrong. Try again.";
}
