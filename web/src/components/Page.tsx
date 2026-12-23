import { type ReactNode, useEffect, ViewTransition } from "react";
import { Link, NavLink, useNavigation, useRouteLoaderData } from "react-router";
import { signOut } from "../api";
import type { loadMe } from "../loaders";
import { useSay } from "../status";
import { Hoist } from "./Hoist";

type Props = {
  title: string;
  /** How the title is drawn on the hull, if it is more than plain text. */
  drawnTitle?: ReactNode;
  about: ReactNode;
  /** The address of the team whose flags fly here. */
  flags?: string;
  /** Drawn under the content, across the whole width. */
  below?: ReactNode;
  children?: ReactNode;
};

/** The person who is signed in. Loaded once, before any page that needs it. */
export const useMe = () => useRouteLoaderData<typeof loadMe>("signed-in");

/** Every page: the hull with the name of what you are looking at, and the content below. */
export function Page({ title, drawnTitle, about, flags, below, children }: Props) {
  const loading = useNavigation().state !== "idle";
  useEffect(() => {
    document.title = title === "Dockyard" ? title : `${title} | Dockyard`;
  }, [title]);
  return (
    <>
      <a className="skip-link" href="#content">
        Skip to the content
      </a>
      {/* The hull has the same name on every page, so it stays put while the content changes. */}
      <ViewTransition name="hull" default="none" share="hull">
        <header className="hull">
          <Navigation />
          <div className="hull-name">
            <ViewTransition name="hull-title" default="none" share="hull-title">
              <div>
                <h1 className={title.length > 40 ? "long-name" : undefined}>
                  {drawnTitle ?? title}
                </h1>
                <p>{about}</p>
              </div>
            </ViewTransition>
            {flags && <Hoist address={flags} layout="rope" travelling />}
          </div>
        </header>
      </ViewTransition>
      <ViewTransition default="none" enter="content-enter" exit="content-exit">
        <main id="content" tabIndex={-1} aria-busy={loading}>
          {children}
        </main>
      </ViewTransition>
      {below}
    </>
  );
}

function Navigation() {
  const me = useMe();
  const say = useSay();
  if (!me) return null;

  async function leave() {
    try {
      await signOut();
      // A full page load, not a jump inside the app: nothing about this person stays in memory.
      window.location.assign("/sign-in");
    } catch {
      say("You are still signed in, because Dockyard did not answer. Try again.", "bad");
    }
  }

  return (
    <nav className="hull-nav" aria-label="Main">
      <Link className="wordmark" to="/">
        Dockyard
      </Link>
      <NavLink to="/" end>
        Teams
      </NavLink>
      <span className="who">{me.display_name}</span>
      <button type="button" onClick={leave}>
        Sign out
      </button>
    </nav>
  );
}
