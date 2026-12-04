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
              Overview
            </NavLink>
            <NavLink to="/bills">Bills</NavLink>
            <NavLink to="/people">
              People
              {incoming.length > 0 && (
                <span className="nav-badge">
                  {incoming.length}
                  <span className="visually-hidden"> new friend {incoming.length === 1 ? "request" : "requests"}</span>
                </span>
              )}
            </NavLink>
            <NavLink to="/tags">Tags</NavLink>
            <Link to="/new" className="button primary small">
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
        <Outlet />
      </main>
    </>
  );
}
