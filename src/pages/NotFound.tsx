import { Link } from "react-router-dom";
import { usePageTitle } from "../lib/usePageTitle";

export function NotFound() {
  usePageTitle("Page not found");
  return (
    <section className="panel narrow">
      <h1>Page not found</h1>
      <p className="empty">That link doesn't go anywhere in the app.</p>
      <Link className="button" to="/">
        Go to overview
      </Link>
    </section>
  );
}
