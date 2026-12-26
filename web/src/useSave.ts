import { useState } from "react";
import { useLocation, useNavigate, useRevalidator } from "react-router";
import { ApiProblem } from "./api";
import { useSay } from "./status";

type Save<T> = {
  change: () => Promise<T>;
  /** The page this change leads to. Without it, this page stays and loads its data again. */
  leadsTo?: string;
  done: (answer: T) => void;
  /** What to do about failures this form knows how to explain, by status code. */
  problems?: Record<number, () => void>;
  /** Where to say anything else. The status line is out of reach while a dialog is open. */
  explain?: (words: string) => void;
};

/** Sends one change to the API, ignores a second click, and brings the page up to date. */
export function useSave() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { revalidate } = useRevalidator();
  const say = useSay();
  const [busy, setBusy] = useState(false);

  async function save<T>({ change, leadsTo = pathname, done, problems = {}, explain }: Save<T>) {
    if (busy) return;
    setBusy(true);
    try {
      const answer = await change();
      if (leadsTo !== pathname) await navigate(leadsTo);
      await revalidate(); // also the list of teams in the sidebar
      done(answer);
    } catch (error) {
      const status = error instanceof ApiProblem ? error.status : -1;
      // The API refused, so this page may be out of date: somebody changed a role, removed the
      // person first, or the session ended (the loaders then lead to the sign-in page).
      if (status >= 400 && status < 500) await revalidate();
      const known = problems[status];
      if (known) known();
      else if (explain) explain(explanation(status));
      else if (status !== 401) say(explanation(status), "bad");
    } finally {
      setBusy(false);
    }
  }
  return { save, busy };
}

function explanation(status: number) {
  if (status === 0) return "Dockyard did not answer. Check your connection and try again.";
  if (status === 403) return "Your role no longer allows this. Ask a maintainer of the team.";
  if (status === 404) return "This no longer exists. Somebody else may have removed it.";
  if (status === 422) return "Dockyard did not accept this. Check what you typed.";
  return "Something failed inside Dockyard. Try again, and tell a platform admin if it repeats.";
}
