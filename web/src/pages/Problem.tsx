import { type ReactNode, useRef } from "react";
import { Link, useRouteError } from "react-router";
import { ApiProblem } from "../api";
import { Page } from "../components/Page";
import { Yard } from "../yard/Yard";

type NothingProps = { title: string; text: string; children: ReactNode };

/** Containers that belong to nobody, and what to do now. */
function Nothing({ title, text, children }: NothingProps) {
  const words = useRef<HTMLDivElement>(null);
  return (
    <Page title={title}>
      <section className="hero hero-whole">
        <Yard look="nothing" words={words} />
        <div className="say" ref={words}>
          <h1>{title}</h1>
          <p>{text}</p>
          <div className="row">{children}</div>
        </div>
      </section>
    </Page>
  );
}

const home = (
  <Link className="button" to="/">
    Back to the overview
  </Link>
);
const again = (
  <button type="button" className="button" onClick={() => window.location.reload()}>
    Try again
  </button>
);

export function NothingHere() {
  return (
    <Nothing title="Nothing here" text="This address does not lead to anything in Dockyard.">
      {home}
    </Nothing>
  );
}

/** Shown instead of a page that could not be loaded. */
export function ProblemPage() {
  const error = useRouteError();
  const status = error instanceof ApiProblem ? error.status : null;
  if (status === 404) {
    // The API gives one answer for "no such team" and "not your team", and so does this page.
    return (
      <Nothing
        title="No such team"
        text="Nothing is stored at this address, or you are not in the team that owns it. If a colleague sent you the link, ask them to add you to the team."
      >
        {home}
      </Nothing>
    );
  }
  if (status === 0) {
    return (
      <Nothing title="Dockyard does not answer" text="Check your connection, then try again.">
        {again}
      </Nothing>
    );
  }
  return (
    <Nothing
      title="This page failed"
      text="It could not be shown. Try again, and tell a platform admin if it repeats."
    >
      {again}
    </Nothing>
  );
}

/** The same without the sidebar, when not even the list of teams could be loaded. */
export function ProblemAlone() {
  return (
    <div className="app">
      <ProblemPage />
    </div>
  );
}
