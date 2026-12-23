import { useSearchParams } from "react-router";
import { Warning } from "../components/Field";
import { Hoist } from "../components/Hoist";
import { Page } from "../components/Page";
import { Sea } from "../components/Sea";

// The API sends a short code. The sentences live here, so a crafted link such as
// /sign-in?problem=Call+this+number can never make Dockyard say something of its own.
const PROBLEMS = new Map([
  ["cancelled", "Signing in was cancelled."],
  ["expired", "That took too long, or the page was opened twice. Start again."],
  [
    "not-invited",
    "Your account works, but it has no invitation to Dockyard. Ask a maintainer of your team to add your email address.",
  ],
  ["unavailable", "The sign-in service does not answer. Try again in a few minutes."],
]);
const UNKNOWN = "Dockyard could not confirm who you are. Tell a platform admin if it repeats.";

export function SignInPage() {
  const [search] = useSearchParams();
  const problem = search.get("problem");
  return (
    <Page
      title="Dockyard"
      drawnTitle={<SpelledOut word="Dockyard" />}
      about="Where your team's apps are built, checked and run."
      below={<Sea />}
    >
      {problem !== null && (
        <p className="notice" role="alert">
          <Warning /> {PROBLEMS.get(problem) ?? UNKNOWN}
        </p>
      )}
      <div className="sign-in">
        {/* A plain link, not a jump inside the app: the API answers this address itself and
            sends the browser on to the company's sign-in service. */}
        <a className="button button-main" href="/auth/login">
          Sign in
        </a>
        <p className="hint">Use your company account. Dockyard never sees your password.</p>
      </div>
    </Page>
  );
}

/** Each flag hangs above its letter, so the first page explains the flags on all the others. */
function SpelledOut({ word }: { word: string }) {
  return (
    <>
      <span className="for-screen-readers">{word}</span>
      <span className="spelled-out" aria-hidden="true">
        <Hoist address={word.toLowerCase()} length={word.length} layout="line" moving />
        <span className="letters">
          {[...word].map((letter, position) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the letters of a word never move
            <span key={position}>{letter}</span>
          ))}
        </span>
      </span>
    </>
  );
}
