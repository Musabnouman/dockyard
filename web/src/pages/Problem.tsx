import { Link, useRouteError } from "react-router";
import { ApiProblem } from "../api";
import { Page } from "../components/Page";
import { Sea } from "../components/Sea";

export function NothingHere() {
  return (
    <Page
      title="Nothing here"
      about="This address does not lead to anything in Dockyard."
      below={<Sea />}
    >
      <p>
        <Link to="/">Go to your teams</Link>
      </p>
    </Page>
  );
}

/** Shown instead of a page that could not be loaded. */
export function ProblemPage() {
  const error = useRouteError();
  if (error instanceof ApiProblem && error.status === 404) {
    // The API gives one answer for "no such team" and "not your team", and so does this page.
    return (
      <Page title="No such team" about="There is no team here that you can see." below={<Sea />}>
        <p>
          If a colleague sent you this link, ask them to add you to the team first.{" "}
          <Link to="/">Go to your teams</Link>
        </p>
      </Page>
    );
  }
  const silent = error instanceof ApiProblem && error.status === 0;
  return (
    <Page
      title={silent ? "No answer" : "Something failed"}
      about={
        silent
          ? "Dockyard did not answer. Check your connection."
          : "This page could not be shown. Tell a platform admin if it repeats."
      }
    >
      <button type="button" className="button button-main" onClick={() => window.location.reload()}>
        Try again
      </button>
    </Page>
  );
}
