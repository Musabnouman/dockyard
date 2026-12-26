import { Menu } from "@animate-ui/react/primitives/base-ui/menu";
import { Fragment, type ReactNode, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import {
  type Health,
  HealthContext,
  OpenContext,
  type Panel,
  useHealth,
  useHealthCheck,
  useOpen,
  useShell,
  useSignOut,
} from "../shell";
import { count } from "../words";
import { Glide, GlideRow } from "./Glide";
import { Icon } from "./Icon";
import { Crate, Face, Logo } from "./Mark";
import { Modal } from "./Modal";
import { NewTeam } from "./NewTeam";
import { Search } from "./Search";

/** Everything around the pages of somebody who is signed in. */
export function Shell() {
  const { pathname } = useLocation();
  const [panel, open] = useState<Panel | null>(null);
  const health = useHealthCheck();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") return;
      event.preventDefault(); // some browsers would go to their own search field
      open((now) => (now === null || now === "menu" ? "search" : now));
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  // On a phone the menu has done its work as soon as another page opens.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the new page is the trigger
  useEffect(() => open((now) => (now === "menu" ? null : now)), [pathname]);

  const close = () => open(null);
  return (
    <OpenContext value={open}>
      <HealthContext value={health}>
        <a className="skip-link" href="#content">
          Skip to the content
        </a>
        <div className="app">
          <aside className="side">
            <Side />
          </aside>
          {/* The key gives every address a fresh page. Without it, "Back" from one team to another
              would keep an address typed for the first team in the form of the second. */}
          <Fragment key={pathname}>
            <Outlet />
          </Fragment>
        </div>
        <Modal
          open={panel === "menu"}
          onClose={close}
          className="drawer"
          side="left"
          aria-label="Menu"
        >
          <Side />
        </Modal>
        <Search open={panel === "search"} onClose={close} />
        <NewTeam open={panel === "new-team"} onClose={close} />
      </HealthContext>
    </OpenContext>
  );
}

const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);

function Side() {
  const shell = useShell();
  const open = useOpen();
  const health = useHealth();
  if (!shell) return null;
  const { me, teams } = shell;
  return (
    <>
      <Link className="brand" to="/">
        <Logo />
        Dockyard
      </Link>
      <button
        type="button"
        className="find"
        aria-keyshortcuts="Control+K Meta+K"
        onClick={() => open("search")}
      >
        <Icon name="search" size={17} />
        Search
        <span className="keys" aria-hidden="true">
          {isMac ? "⌘ K" : "Ctrl K"}
        </span>
      </button>
      <nav className="side-nav" aria-label="Main">
        <Glide>
          <SideLink to="/" glyph={<Icon name="layout-dashboard" />}>
            Overview
          </SideLink>
          <SideLink to="/activity" glyph={<Icon name="history" />}>
            Activity
          </SideLink>
          <div className="group">
            <span id="side-teams">Teams</span>
            {me.is_platform_admin && (
              <button
                type="button"
                className="mini"
                aria-label="New team"
                onClick={() => open("new-team")}
              >
                <Icon name="plus" size={16} />
              </button>
            )}
          </div>
          <ul aria-labelledby="side-teams">
            {teams.map((team) => (
              <li key={team.slug}>
                <SideLink
                  to={`/teams/${team.slug}`}
                  glyph={<Crate color={team.color} />}
                  problem={team.has_maintainer ? undefined : "has no maintainer"}
                >
                  {team.name}
                </SideLink>
              </li>
            ))}
          </ul>
        </Glide>
      </nav>
      <HealthLine health={health} />
      <Me />
    </>
  );
}

type SideLinkProps = { to: string; glyph: ReactNode; problem?: string; children: ReactNode };

function SideLink({ to, glyph, problem, children }: SideLinkProps) {
  return (
    <GlideRow value={to}>
      <NavLink to={to} end className={({ isActive }) => (isActive ? "side-link on" : "side-link")}>
        {glyph}
        <span className="side-name">{children}</span>
        {problem && (
          <>
            <Icon name="triangle-alert" size={15} width={2} className="warn" />
            <span className="for-screen-readers">, {problem}</span>
          </>
        )}
      </NavLink>
    </GlideRow>
  );
}

function HealthLine({ health }: { health: Health }) {
  const bad =
    health === "silent"
      ? "Dockyard does not answer"
      : health?.sign_in_ms === null && "Sign-in service is silent";
  return (
    <p className="health">
      {bad ? (
        <Icon name="triangle-alert" size={16} width={2} className="warn" />
      ) : (
        <Icon name="circle-check" size={16} width={2} className={health ? "good" : undefined} />
      )}
      {bad || (health ? "All services answer" : "Asking the services")}
    </p>
  );
}

function Me() {
  const me = useShell()?.me;
  const signOut = useSignOut();
  if (!me) return null;
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className="me">
        <Face name={me.display_name} />
        <span className="me-name">
          <b>{me.display_name}</b>
          <small>{me.is_platform_admin ? "Platform admin" : count(me.teams.length, "team")}</small>
        </span>
        <Icon name="chevrons-up-down" size={16} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="top" align="start" sideOffset={6} className="menu-place">
          <Menu.Popup className="menu">
            <p className="menu-note">{me.email}</p>
            <Menu.Item className="menu-item" onClick={signOut}>
              Sign out
              <Icon name="log-out" size={16} />
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
