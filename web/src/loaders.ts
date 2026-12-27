/** Loaders fetch what a page needs before the page is shown. */

import { type LoaderFunctionArgs, redirect } from "react-router";
import {
  type Action,
  ApiProblem,
  type Change,
  getChanges,
  getMe,
  getOverview,
  getTeam,
  getTeams,
} from "./api";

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

/** Who I am and which teams I see: every page needs it, so it is loaded once for all of them. */
export async function loadShell(args: LoaderFunctionArgs) {
  const [me, teams] = await signedIn(args, Promise.all([getMe(), getTeams()]));
  return { me, teams };
}

const LINES = 6; // of the log, on the side of a page

/** The first page is also where signing in ends, so this is where we pick up the lost page. */
export async function loadOverview(args: LoaderFunctionArgs) {
  const [overview, latest] = await signedIn(
    args,
    Promise.all([getOverview(), getChanges({ limit: LINES })]),
  );
  const page = sessionStorage.getItem(PAGE_TO_RETURN_TO);
  sessionStorage.removeItem(PAGE_TO_RETURN_TO);
  if (page) throw redirect(page);
  return { overview, latest };
}

export async function loadTeam(args: LoaderFunctionArgs) {
  const slug = args.params.slug ?? "";
  const [team, latest] = await signedIn(
    args,
    Promise.all([getTeam(slug), getChanges({ team: slug, limit: LINES })]),
  );
  return { team, latest };
}

export type Filter = { team?: string; action?: Action };

const KINDS = new Map<string, Action>([
  ["added", "member_added"],
  ["changed", "role_changed"],
  ["removed", "member_removed"],
  ["created", "team_created"],
]);

/** /activity?team=payments&kind=added */
export const readFilter = (search: URLSearchParams): Filter => ({
  team: search.get("team") ?? undefined,
  action: KINDS.get(search.get("kind") ?? ""),
});

export function writeFilter({ team, action }: Filter): URLSearchParams {
  const search = new URLSearchParams();
  if (team) search.set("team", team);
  for (const [kind, meant] of KINDS) if (meant === action) search.set("kind", kind);
  return search;
}

const PAGE = 20;

/** One page of the log. It asks for one line more than it shows, to know whether there are more. */
export async function getLog(filter: Filter, before?: number) {
  const lines: Change[] = await getChanges({ ...filter, before, limit: PAGE + 1 });
  return { lines: lines.slice(0, PAGE), more: lines.length > PAGE };
}

export async function loadActivity(args: LoaderFunctionArgs) {
  const filter = readFilter(new URL(args.request.url).searchParams);
  const [log, { weeks }] = await signedIn(args, Promise.all([getLog(filter), getOverview()]));
  return { log, weeks };
}

/** Somebody who is already signed in has no use for the sign-in page. */
export async function loadSignIn() {
  const me = await getMe().catch(() => null);
  if (me) throw redirect("/");
  return null;
}
