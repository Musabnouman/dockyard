/** Which page belongs to which address, and what it loads first. */

import type { RouteObject } from "react-router";
import { App } from "./App";
import { Page } from "./components/Page";
import { loadMe, loadSignIn, loadTeam, loadTeams } from "./loaders";
import { NothingHere, ProblemPage } from "./pages/Problem";
import { SignInPage } from "./pages/SignIn";
import { TeamPage } from "./pages/Team";
import { TeamsPage } from "./pages/Teams";

export const routes: RouteObject[] = [
  {
    Component: App,
    ErrorBoundary: ProblemPage,
    HydrateFallback: () => <Page title="Dockyard" about="Loading" />,
    children: [
      { path: "/sign-in", loader: loadSignIn, Component: SignInPage },
      {
        id: "signed-in",
        loader: loadMe,
        children: [
          {
            // A problem on one page keeps the navigation above it working.
            ErrorBoundary: ProblemPage,
            children: [
              { path: "/", loader: loadTeams, Component: TeamsPage },
              { path: "/teams/:slug", loader: loadTeam, Component: TeamPage },
              { path: "*", Component: NothingHere },
            ],
          },
        ],
      },
    ],
  },
];
