/** What every page can ask of the frame around it. */

import { createContext, useContext, useEffect, useState } from "react";
import { useRouteLoaderData } from "react-router";
import { ApiProblem, getServices, type Services, signOut } from "./api";
import type { loadShell } from "./loaders";
import { useSay } from "./status";

/** Who is signed in, and the teams they see. Nothing on a page that needs no signing in. */
export const useShell = () => useRouteLoaderData<typeof loadShell>("shell");

export type Panel = "search" | "new-team" | "menu";
export const OpenContext = createContext<(panel: Panel | null) => void>(() => {});
/** Opens the search, the form for a new team, or the menu on a phone. */
export const useOpen = () => useContext(OpenContext);

/** null: not known yet. "silent": Dockyard itself did not answer. */
export type Health = Services | "silent" | null;
export const HealthContext = createContext<Health>(null);
export const useHealth = () => useContext(HealthContext);

const A_MINUTE = 60_000;

/**
 * Asked after the page is there, because a service that does not answer takes two seconds to be
 * noticed. Then once a minute, while somebody is looking.
 */
export function useHealthCheck(): Health {
  const [health, setHealth] = useState<Health>(null);
  useEffect(() => {
    let gone = false;
    const ask = async () => {
      if (document.visibilityState === "hidden") return;
      const answer = await getServices().catch((error) =>
        // Signed out in another window: the next click leads to the sign-in page anyway.
        error instanceof ApiProblem && error.status === 401 ? null : ("silent" as const),
      );
      if (!gone) setHealth(answer);
    };
    ask();
    const timer = setInterval(ask, A_MINUTE);
    document.addEventListener("visibilitychange", ask);
    return () => {
      gone = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ask);
    };
  }, []);
  return health;
}

export function useSignOut() {
  const say = useSay();
  return async () => {
    try {
      await signOut();
      // A full page load, not a jump inside the app: nothing about this person stays in memory.
      window.location.assign("/sign-in");
    } catch {
      say("You are still signed in, because Dockyard did not answer. Try again.", "bad");
    }
  };
}
