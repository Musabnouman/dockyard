/** Loaders fetch what a page needs before the page is shown. */

import { type LoaderFunctionArgs, redirect } from "react-router";
import { ApiProblem, getMe, getTeam, getTeams } from "./api";

const PAGE_TO_RETURN_TO = "dockyard:page-to-return-to";

/** Not signed in (any more)? Remember which team was open and go to the sign-in page. */
async function signedIn<T>({ request }: LoaderFunctionArgs, answer: Promise<T>): Promise<T> {
  try {
    return await answer;
  } catch (error) {
    if (!(error instanceof ApiProblem && error.status === 401)) throw error;
    const { pathname } = new URL(request.url);
    // Only our own team pages. A link like //evil.example would otherwise be "remembered" too,
    // and signing in would then send the person to another website.
    if (pathname.startsWith("/teams/")) sessionStorage.setItem(PAGE_TO_RETURN_TO, pathname);
    throw redirect("/sign-in");
  }
}

export const loadMe = (args: LoaderFunctionArgs) => signedIn(args, getMe());

export const loadTeam = (args: LoaderFunctionArgs) =>
  signedIn(args, getTeam(args.params.slug ?? ""));

/** The home page is also where signing in ends, so this is where we pick up the lost page. */
export async function loadTeams(args: LoaderFunctionArgs) {
  const teams = await signedIn(args, getTeams());
  const page = sessionStorage.getItem(PAGE_TO_RETURN_TO);
  sessionStorage.removeItem(PAGE_TO_RETURN_TO);
  if (page) throw redirect(page);
  return teams;
}

/** Somebody who is already signed in has no use for the sign-in page. */
export async function loadSignIn() {
  const me = await getMe().catch(() => null);
  if (me) throw redirect("/");
  return null;
}
