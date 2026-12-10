import { Link } from "react-router-dom";
import { usePageTitle } from "../lib/usePageTitle";

export function NotFound() {
  usePageTitle("Page not found");
  return (
    <section className="receipt void-receipt">
      <span className="void-stamp" aria-hidden="true">
        Void
      </span>
      <h1 className="receipt-title">Page not found</h1>
      <p className="receipt-meta">That link doesn't go anywhere in the app.</p>
      <Link className="button primary" to="/">
        Go to overview
      </Link>
    </section>
  );
}
