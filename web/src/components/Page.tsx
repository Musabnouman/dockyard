import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigation, useNavigationType } from "react-router";
import { useOpen, useShell } from "../shell";
import { getReady, switchTheme, useTheme } from "../theme";
import { Icon } from "./Icon";
import { Logo } from "./Mark";

type Props = {
  title: string;
  /** What this page belongs to, shown before its title. */
  within?: string;
  /** Buttons at the top right. */
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
};

/** The window that a page appears in, with its title and the buttons that every page has. */
export function Page({ title, within, actions, className = "", children }: Props) {
  const loading = useNavigation().state !== "idle";
  const window = useRef<HTMLElement>(null);
  const signedIn = useShell() !== undefined;
  const open = useOpen();
  useScrollMemory(window);
  useEffect(() => {
    document.title = `${title} | Dockyard`;
  }, [title]);
  return (
    <main
      id="content"
      className={`window ${className}`}
      tabIndex={-1}
      aria-busy={loading}
      ref={window}
    >
      <div className="bar">
        <p className="crumb">
          <Logo size={24} />
          {within && (
            <>
              <span>{within}</span>
              <Icon name="chevron-right" size={15} />
            </>
          )}
          <b>{title}</b>
        </p>
        <div className="acts">
          {actions}
          <ThemeButton />
          {signedIn && (
            <button
              type="button"
              className="only menu-button"
              aria-label="Menu"
              onClick={() => open("menu")}
            >
              <Icon name="menu" />
            </button>
          )}
        </div>
      </div>
      {children}
    </main>
  );
}

function ThemeButton() {
  const theme = useTheme();
  return (
    <button
      type="button"
      className="only"
      data-theme-button
      aria-label={theme === "day" ? "Switch to night" : "Switch to daylight"}
      onPointerEnter={(event) => getReady(event.currentTarget)}
      onFocus={(event) => getReady(event.currentTarget)}
      onClick={(event) => switchTheme(event.currentTarget)}
    >
      <Icon name={theme === "day" ? "moon" : "sun"} size={17} />
    </button>
  );
}

const places = new Map<string, number>();

/** "Back" returns to where one was on that page. The browser does this only for whole pages. */
function useScrollMemory(window: RefObject<HTMLElement | null>) {
  const { key } = useLocation();
  const cameBack = useNavigationType() === "POP";
  useLayoutEffect(() => {
    const box = window.current;
    if (!box) return;
    const place = cameBack && places.get(key);
    if (place) box.scrollTop = place;
    const remember = () => places.set(key, box.scrollTop);
    box.addEventListener("scroll", remember, { passive: true });
    return () => box.removeEventListener("scroll", remember);
  }, [key, cameBack, window]);
}
