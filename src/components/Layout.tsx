import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { APP_NAME } from "../config";
import { useProfile } from "../state/session";
import { useBills } from "../state/bills";
import { useFriends } from "../state/friends";
import { Avatar, BrandMark } from "./bits";

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

const ICONS = {
  overview: "M4 13.5 12 5l8 8.5M6.5 11v8h11v-8",
  bills: "M6 3.5h12v17l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3-2 1.3zM9 8.5h6M9 12h6M9 15.5h3",
  people: "M9 11a3.25 3.25 0 1 0 0-6.5A3.25 3.25 0 0 0 9 11Zm-5.5 8.5c.5-3.3 2.7-5.5 5.5-5.5s5 2.2 5.5 5.5M16 4.8a3.25 3.25 0 0 1 0 6.1m2.5 8.6c-.3-2.1-1.2-3.7-2.6-4.6",
  tags: "M9.5 4 7.5 20M16.5 4l-2 16M4.5 9h15M3.5 15h15",
  new: "M12 5v14M5 12h14",
} as const;

/** Small line icons for the tab bar on phones. */
function NavIcon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

export function Layout() {
  const profile = useProfile();
  const { fromCache, loaded } = useBills();
  const { incoming } = useFriends();
  const online = useOnline();
  const location = useLocation();
  const main = useRef<HTMLElement>(null);

  // On navigation, start at the top and move focus to the new page for screen readers.
  useEffect(() => {
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [location.pathname]);

  return (
    <>
      <a className="skip-link" href="#view">
        Skip to content
      </a>
      <header className="topbar">
        <div className="topbar-inner">
          <Link className="brand" to="/">
            <BrandMark />
            <span>{APP_NAME}</span>
          </Link>
          <nav className="topnav" aria-label="Main">
            <NavLink to="/" end>
              <NavIcon name="overview" />
              Overview
            </NavLink>
            <NavLink to="/bills">
              <NavIcon name="bills" />
              Bills
            </NavLink>
            <NavLink to="/people">
              <NavIcon name="people" />
              People
              {incoming.length > 0 && (
                <span className="nav-badge">
                  {incoming.length}
                  <span className="visually-hidden"> new friend {incoming.length === 1 ? "request" : "requests"}</span>
                </span>
              )}
            </NavLink>
            <NavLink to="/tags">
              <NavIcon name="tags" />
              Tags
            </NavLink>
            <Link to="/new" className="button primary small nav-new">
              <NavIcon name="new" />
              New bill
            </Link>
          </nav>
          <NavLink className="account" to="/settings" aria-label={`Settings for ${profile.displayName}`}>
            <span className="account-text">
              <span>{profile.displayName}</span>
              <span className="account-username">@{profile.username}</span>
            </span>
            <Avatar name={profile.displayName} />
          </NavLink>
        </div>
      </header>

      {(!online || (loaded && fromCache)) && (
        <p className="status-banner" role="status">
          {online
            ? "Connecting… showing bills saved on this device."
            : "You're offline. Changes you make are saved here and sync when you reconnect."}
        </p>
      )}

      <main id="view" className="view" tabIndex={-1} ref={main}>
        <div className="page" key={location.pathname}>
          <Outlet />
        </div>
      </main>
    </>
  );
}
