import { AnimateUIProvider } from "@animate-ui/react/provider";
import { CSPProvider } from "@base-ui/react/csp-provider";
import { MotionConfig } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Outlet, ScrollRestoration, useLocation } from "react-router";
import { Icon } from "./components/Icon";
import { Tips } from "./components/Tip";
import { type Say, SayContext, type Status } from "./status";

/** What stays in place while pages come and go: the status line and the keyboard focus. */
export function App() {
  const { pathname } = useLocation();
  const [status, setStatus] = useState<Status | null>(null);
  const say: Say = (words, kind = "good", page = pathname) => setStatus({ words, kind, page });

  // A jump inside the app does not reload the page, so the browser would leave the keyboard and
  // the screen reader on a link that is gone. Take them to the new content.
  // The first page gets the focus as well: only then do the arrow keys scroll it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the new page is the trigger
  useEffect(() => {
    document.querySelector("main")?.focus({ preventScroll: true });
  }, [pathname]);

  const current = status?.page === pathname ? status : null;
  return (
    // Dockyard's content rules forbid style elements, so Base UI must not add its own. The one it
    // would need is in styles.css.
    <CSPProvider disableStyleElements>
      <AnimateUIProvider reducedMotion="user">
        <MotionConfig reducedMotion="user">
          <SayContext value={say}>
            <Outlet />
            <Tips />
            {/* Always present, even when empty: screen readers announce changes inside it. */}
            <div className="status-line" role="status">
              {current && <StatusCard status={current} onClose={() => setStatus(null)} />}
            </div>
            <ScrollRestoration />
          </SayContext>
        </MotionConfig>
      </AnimateUIProvider>
    </CSPProvider>
  );
}

const LONG_ENOUGH = 7_000;

/** Good news leaves by itself, but not from under the pointer. Bad news stays. */
function StatusCard({ status, onClose }: { status: Status; onClose: () => void }) {
  const card = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (status.kind === "bad") return;
    const timer = setInterval(() => {
      if (!card.current?.matches(":hover, :focus-within")) close.current();
    }, LONG_ENOUGH);
    return () => clearInterval(timer);
  }, [status]);
  return (
    <div className={`status status-${status.kind}`} ref={card}>
      <Icon name={status.kind === "good" ? "circle-check" : "circle-alert"} width={2} />
      <p>{status.words}</p>
      <button type="button" className="mini" aria-label="Dismiss" onClick={onClose}>
        <Icon name="x" size={16} />
      </button>
    </div>
  );
}
