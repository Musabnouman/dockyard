/** Which page belongs to which address, and what it loads first. */

import type { RouteObject } from "react-router";
import { App } from "./App";
import { Logo } from "./components/Mark";
import { Shell } from "./components/Shell";
import { loadActivity, loadOverview, loadShell, loadSignIn, loadTeam } from "./loaders";
import { ActivityPage } from "./pages/Activity";
import { OverviewPage } from "./pages/Overview";
import { NothingHere, ProblemAlone, ProblemPage } from "./pages/Problem";
import { SignInPage } from "./pages/SignIn";
import { TeamPage } from "./pages/Team";

export const routes: RouteObject[] = [
  {
    Component: App,
    ErrorBoundary: ProblemAlone,
    HydrateFallback: () => (
      <div className="starting" role="img" aria-label="Loading">
        <Logo size={44} />
      </div>
    ),
    children: [
      { path: "/sign-in", loader: loadSignIn, Component: SignInPage },
      {
        id: "shell",
        loader: loadShell,
        Component: Shell,
        children: [
          {
            // A problem on one page keeps the sidebar next to it working.
            ErrorBoundary: ProblemPage,
            children: [
              { path: "/", loader: loadOverview, Component: OverviewPage },
              { path: "/teams/:slug", loader: loadTeam, Component: TeamPage },
              { path: "/activity", loader: loadActivity, Component: ActivityPage },
              { path: "*", Component: NothingHere },
            ],
          },
        ],
      },
    ],
  },
];
