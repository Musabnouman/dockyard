import { Fragment, useEffect, useRef, useState } from "react";
import { Outlet, ScrollRestoration, useLocation } from "react-router";
import { type Say, SayContext, type Status } from "./status";

/** What stays in place while pages come and go: the status line and the keyboard focus. */
export function App() {
  const { pathname } = useLocation();
  const [status, setStatus] = useState<Status | null>(null);
  const say: Say = (words, kind = "good", page = pathname) => setStatus({ words, kind, page });

  // A jump inside the app does not reload the page, so the browser would leave the keyboard and
  // the screen reader on a link that is gone. Take them to the new content.
  const previousPage = useRef(pathname);
  useEffect(() => {
    if (previousPage.current === pathname) return;
    previousPage.current = pathname;
    document.querySelector("main")?.focus({ preventScroll: true });
  }, [pathname]);

  const current = status?.page === pathname ? status : null;
  return (
    <SayContext value={say}>
      {/* The key gives every address a fresh page. Without it, "Back" from one team to another
          would keep an address typed for the first team in the form of the second. */}
      <Fragment key={pathname}>
        <Outlet />
      </Fragment>
      {/* Always present, even when empty: screen readers announce changes inside it. */}
      <div className="status-line" role="status">
        {current && (
          <div className={`status status-${current.kind}`}>
            <p>{current.words}</p>
            <button type="button" onClick={() => setStatus(null)}>
              Dismiss
            </button>
          </div>
        )}
      </div>
      <ScrollRestoration />
    </SayContext>
  );
}
