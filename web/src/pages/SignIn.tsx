import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router";
import { Icon } from "../components/Icon";
import { Logo } from "../components/Mark";
import { Yard } from "../yard/Yard";

// The API sends a short code. The sentences live here, so a crafted link such as
// /sign-in?problem=Call+this+number can never make Dockyard say something of its own.
const PROBLEMS = new Map([
  ["cancelled", "Signing in was cancelled."],
  ["expired", "That took too long, or the page was opened twice. Start again."],
  [
    "not-invited",
    "Your account works, but nobody has added it to a team. Ask a maintainer of your team to add your email address.",
  ],
  ["unavailable", "The sign-in service does not answer. Try again in a few minutes."],
]);
const UNKNOWN = "Dockyard could not confirm who you are. Tell a platform admin if it repeats.";

/** Always at night, whatever the rest of the app is set to. */
export function SignInPage() {
  const [search] = useSearchParams();
  const problem = search.get("problem");
  const words = useRef<HTMLDivElement>(null);
  useEffect(() => {
    document.title = "Sign in | Dockyard";
  }, []);
  return (
    <main className="gate night" tabIndex={-1}>
      <Yard look="gate" words={words} alwaysNight />
      <p className="brand">
        <Logo size={32} />
        Dockyard
      </p>
      <div className="say" ref={words}>
        <h1>Sign in</h1>
        <p>Use your company account. Only people who were added to a team can get in.</p>
        {problem !== null && (
          <p className="notice" role="alert">
            <Icon name="triangle-alert" width={2} className="warn" />
            {PROBLEMS.get(problem) ?? UNKNOWN}
          </p>
        )}
        {/* A plain link, not a jump inside the app: the API answers this address itself and
            sends the browser on to the company's sign-in service. */}
        <a className="button" href="/auth/login">
          Continue
        </a>
      </div>
    </main>
  );
}
