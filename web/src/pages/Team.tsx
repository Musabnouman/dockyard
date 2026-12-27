import { AnimatePresence, motion } from "motion/react";
import { type FormEvent, type RefObject, useMemo, useRef, useState } from "react";
import { Link, useLoaderData, useNavigate } from "react-router";
import { type Me, type Member, type Role, removeMember, setMember, type TeamDetail } from "../api";
import { Big } from "../components/Big";
import { Choice } from "../components/Choice";
import { Feed } from "../components/Feed";
import { Field, FormProblem, useFocusFirstError } from "../components/Field";
import { Icon } from "../components/Icon";
import { Face } from "../components/Mark";
import { Modal, ModalText, ModalTitle } from "../components/Modal";
import { Page } from "../components/Page";
import type { loadTeam } from "../loaders";
import { paint } from "../paints";
import { EMAIL } from "../rules";
import { useShell } from "../shell";
import { useSay } from "../status";
import { useSave } from "../useSave";
import { count, date, list, roleName } from "../words";
import { cargoOf, needyOf } from "../yard/views";
import { Yard } from "../yard/Yard";

const ROLES = (["viewer", "developer", "maintainer"] as const).map(
  (role) => [role, roleName(role)] as const,
);
const SHOWN = 5; // of what happened here

export function TeamPage() {
  const { team, latest } = useLoaderData<typeof loadTeam>();
  const shell = useShell();
  const navigate = useNavigate();
  const words = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const email = useRef<HTMLInputElement>(null);
  const cargo = useMemo(() => cargoOf(shell?.teams ?? [], team.slug), [shell?.teams, team.slug]);
  const needy = useMemo(() => needyOf([team]), [team]);
  if (!shell) return null;
  // Only decides which controls to show. The API decides what is allowed, on every request.
  const mayChange = shell.me.is_platform_admin || team.my_role === "maintainer";

  function goToForm() {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    email.current?.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
    email.current?.focus({ preventScroll: true });
  }

  return (
    <Page
      title={team.name}
      within="Teams"
      light={team.has_maintainer ? paint(team.color) : "var(--warn)"}
      yard={
        <Yard
          look="one"
          cargo={cargo}
          only={team.slug}
          needy={needy}
          words={words}
          below={board}
          onPick={(slug) => navigate(`/teams/${slug}`)}
        />
      }
    >
      <section className="hero hero-team">
        <div className="say" ref={words}>
          <HowMany team={team} />
          <h1>{team.name}</h1>
          <p>{lead(team, shell.me)}</p>
          {mayChange && (
            <div className="row">
              <button type="button" className="button" onClick={goToForm}>
                <Icon name="user-plus" width={2} />
                Add someone
              </button>
            </div>
          )}
        </div>
      </section>
      <div className="board" ref={board}>
        <div className="col">
          <People team={team} me={shell.me} mayChange={mayChange} email={email} />
        </div>
        <div className="col col-side">
          <section className="panel" aria-labelledby="here">
            <div className="head">
              <h2 id="here">What happened here</h2>
            </div>
            <Feed changes={latest.slice(0, SHOWN)} here />
            {latest.length > SHOWN && (
              <Link className="more" to={`/activity?team=${team.slug}`}>
                See everything that happened here
              </Link>
            )}
          </section>
          <WhoMayDoWhat />
        </div>
      </div>
    </Page>
  );
}

/** People, unless nobody of them can run the team: then that is the number to know. */
function HowMany({ team: { members, has_maintainer: hasOne } }: { team: TeamDetail }) {
  if (!hasOne) return <Big number={0}>maintainers</Big>;
  return <Big number={members.length}>{members.length === 1 ? "person" : "people"}</Big>;
}

function lead(team: TeamDetail, me: Me) {
  const { members, created_by: by, has_maintainer: hasOne } = team;
  const missing = members.filter((member) => !member.has_signed_in).length;
  const people =
    members.length === 0 ? "nobody is in this team" : count(members.length, "person", "people");
  const all = missing === members.length ? "none of them signed in yet" : null;
  const some = `${missing} of them ${missing === 1 ? "has" : "have"} not signed in yet`;
  const who = members.length === 1 ? "not signed in yet" : (all ?? some);
  const creator = by && (by.id === me.id ? "You" : by.name);
  const day = date(new Date(team.created_at));
  // The number above already says how many people there are, unless none of them runs the team.
  const first = [!hasOne && people, missing > 0 && who].filter(Boolean).join(", ");
  return `${first && `${first.charAt(0).toUpperCase()}${first.slice(1)}. `}${
    creator ? `${creator} created this team` : "This team was created"
  } on ${day}.`;
}

function whoCanHelp({ members }: TeamDetail) {
  const names = members.filter((m) => m.role === "maintainer").map((m) => m.display_name);
  if (names.length === 0) return "Only a platform admin can change who is in this team.";
  return `To change who is in this team, ask ${list(names, "disjunction")}.`;
}

/** Something that is asked before it is done. */
type Question = { member: Member; role: Role | null }; // null: out of the team

type PeopleProps = {
  team: TeamDetail;
  me: Me;
  mayChange: boolean;
  email: RefObject<HTMLInputElement | null>;
};

function People({ team, me, mayChange, email }: PeopleProps) {
  const say = useSay();
  const { save } = useSave();
  const [question, setQuestion] = useState<Question | null>(null);
  const [saving, setSaving] = useState<Question | null>(null); // already shown, not yet stored
  const heading = useRef<HTMLHeadingElement>(null);
  // For the moment after a question: its window is gone by then, and maybe the person as well.
  const now = useRef({ members: team.members, asked: "" });
  now.current.members = team.members;
  if (question) now.current.asked = question.member.user_id;
  const isLast = (member: Member) =>
    member.role === "maintainer" &&
    team.members.filter((m) => m.role === "maintainer").length === 1;

  function change(member: Member, role: Role) {
    // An admin keeps control of every team anyway. Anybody else could lock themself out.
    const givesUpControl = member.user_id === me.id && !me.is_platform_admin;
    if (member.role === "maintainer" && (givesUpControl || isLast(member))) {
      setQuestion({ member, role });
      return;
    }
    setSaving({ member, role });
    save({
      change: () => setMember(team.slug, { email: member.email, role }),
      done: () => say(`${member.display_name} is now ${role} in ${team.name}.`),
    }).finally(() => setSaving(null));
  }

  return (
    <section className="panel people" aria-labelledby="people">
      <div className="head">
        <h2 id="people" ref={heading} tabIndex={-1}>
          People
        </h2>
        {!team.has_maintainer && (
          <p className="note">
            <Icon name="triangle-alert" width={2} className="warn" />
            Nobody here is maintainer.{mayChange && " Make someone maintainer below."}
          </p>
        )}
      </div>
      {mayChange ? (
        <AddMember team={team} field={email} />
      ) : (
        <p className="aside">{whoCanHelp(team)}</p>
      )}
      {team.members.length > 0 && (
        <div className="tr th" aria-hidden="true">
          <span>Person</span>
          <span>Role</span>
          <span>In the team since</span>
        </div>
      )}
      <ul>
        <AnimatePresence initial={false}>
          {team.members.map((member) => {
            const isMe = member.user_id === me.id;
            const who = member.display_name;
            const role = saving?.member.user_id === member.user_id ? saving.role : member.role;
            return (
              <motion.li
                key={member.user_id}
                className="person"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.26, ease: [0.23, 1, 0.32, 1] }}
              >
                <div className="tr">
                  <span className="who">
                    <Face name={who} />
                    <span>
                      <b>
                        {who}
                        {isMe && " (you)"}
                      </b>
                      <small>{member.email}</small>
                    </span>
                  </span>
                  {mayChange ? (
                    <Choice
                      className="pick role-now"
                      label={`Role of ${who}`}
                      value={role ?? member.role}
                      options={ROLES}
                      onChange={(next) => change(member, next)}
                    />
                  ) : (
                    <span className="role-now">{roleName(member.role)}</span>
                  )}
                  <span className="since dim">
                    <span className="for-screen-readers">in the team since </span>
                    <span>{date(new Date(member.since))}</span>
                    {!member.has_signed_in && (
                      <small>
                        <Icon name="clock" width={2} />
                        has not signed in yet
                      </small>
                    )}
                  </span>
                  {mayChange && (
                    <button
                      type="button"
                      className="mini"
                      aria-label={isMe ? `Leave ${team.name}` : `Remove ${who}`}
                      onClick={() => setQuestion({ member, role: null })}
                    >
                      <Icon name="user-minus" />
                    </button>
                  )}
                </div>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
      {team.members.length === 0 && (
        <p className="aside">Nobody is in this team yet. Start with a maintainer.</p>
      )}
      <Modal
        open={question !== null}
        onClose={() => setQuestion(null)}
        role="alertdialog"
        className="question"
        // Back to the button that asked. If it is gone together with the person, to the top of the
        // list.
        finalFocus={() =>
          now.current.members.some((m) => m.user_id === now.current.asked) || heading.current
        }
      >
        {question && (
          <Ask
            {...question}
            team={team}
            me={me}
            isLast={isLast(question.member)}
            onClose={() => setQuestion(null)}
          />
        )}
      </Modal>
    </section>
  );
}

type AskProps = Question & { team: TeamDetail; me: Me; isLast: boolean; onClose: () => void };

function Ask({ member, role, team, me, isLast, onClose }: AskProps) {
  const say = useSay();
  const { save, busy } = useSave();
  const [problem, setProblem] = useState("");
  const isMe = member.user_id === me.id;
  const losesAccess = isMe && !me.is_platform_admin;
  const who = member.display_name;

  const texts = role
    ? {
        title: isMe ? `Become ${role} in ${team.name}?` : `Make ${who} ${role}?`,
        text: losesAccess
          ? "You can then no longer change who is in the team, and you cannot undo this yourself."
          : `${isMe ? "You" : who} will no longer decide who is in ${team.name}.`,
        no: isMe ? "Stay maintainer" : `Keep ${who} as maintainer`,
        yes: isMe ? `Become ${role}` : `Make ${who} ${role}`,
      }
    : {
        title: isMe ? `Leave ${team.name}?` : `Remove ${who} from ${team.name}?`,
        text: losesAccess
          ? "You lose access at once. Only somebody who manages the team can add you again."
          : isMe
            ? "You still see this team, because you are a platform admin."
            : `${who} will no longer see this team. You can add ${who} again at any time.`,
        no: isMe ? "Stay" : `Keep ${who}`,
        yes: isMe ? `Leave ${team.name}` : `Remove ${who}`,
      };

  function confirm() {
    const removed = isMe ? `You left ${team.name}.` : `Removed ${who} from ${team.name}.`;
    save<unknown>({
      change: () =>
        role
          ? setMember(team.slug, { email: member.email, role })
          : removeMember(team.slug, member.user_id),
      // Without this, the page would try to show me a team I may no longer see.
      leadsTo: losesAccess && !role ? "/" : undefined,
      done: () => {
        onClose();
        if (role) say(`${who} is now ${role} in ${team.name}.`);
        else say(removed, "good", losesAccess ? "/" : undefined);
      },
      problems: role
        ? {}
        : {
            404: () => {
              onClose();
              say(`${who} was already removed from ${team.name}.`);
            },
          },
      explain: setProblem,
    });
  }

  return (
    <>
      <ModalTitle>{texts.title}</ModalTitle>
      <ModalText>{texts.text}</ModalText>
      {isLast && (
        <p className="note">
          <Icon name="triangle-alert" width={2} className="warn" />
          Nobody will be left who can manage the team, except platform admins.
        </p>
      )}
      <FormProblem>{problem}</FormProblem>
      <div className="row row-end">
        <button type="button" className="button button-quiet" onClick={onClose}>
          {texts.no}
        </button>
        <button type="button" className="button button-stop" aria-disabled={busy} onClick={confirm}>
          {texts.yes}
        </button>
      </div>
    </>
  );
}

type AddProps = { team: TeamDetail; field: RefObject<HTMLInputElement | null> };

function AddMember({ team, field }: AddProps) {
  const say = useSay();
  const { save, busy } = useSave();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("viewer"); // the safest role is the one you get by default
  const [errors, setErrors] = useState<{ email?: string }>({});
  const form = useFocusFirstError(errors);

  function submit(event: FormEvent) {
    event.preventDefault();
    const address = email.trim().toLowerCase();
    // The API would quietly change this person's role. Here that is probably a mistake.
    const existing = team.members.find((member) => member.email === address);
    if (existing) {
      setErrors({ email: `${existing.display_name} is already in ${team.name}.` });
      return;
    }
    if (!EMAIL.test(address)) {
      setErrors({ email: "Write an email address, like nina@example.com." });
      return;
    }
    setErrors({});
    save({
      change: () => setMember(team.slug, { email: address, role }),
      done: () => {
        say(`Added ${address} to ${team.name} as ${role}.`);
        setEmail("");
        setRole("viewer");
        // Ready for the next person, unless somebody has already gone on to something else.
        if (form.current?.contains(document.activeElement)) {
          field.current?.focus({ preventScroll: true });
        }
      },
    });
  }

  return (
    <form className="add" ref={form} onSubmit={submit} noValidate>
      <Field
        ref={field}
        label="Email"
        type="email"
        autoCapitalize="none"
        placeholder="name@example.com"
        value={email}
        error={errors.email}
        onChange={(event) => setEmail(event.target.value)}
      />
      <div className="field">
        <span className="label" aria-hidden="true">
          Role
        </span>
        <Choice label="Role" className="in" value={role} options={ROLES} onChange={setRole} />
      </div>
      <button type="submit" className="button" aria-disabled={busy}>
        {team.name.length > 12 ? "Add to the team" : `Add to ${team.name}`}
      </button>
    </form>
  );
}

const MAY = [
  ["Viewer", "Sees the team and what happens in it"],
  ["Developer", "Will also ship its apps, once apps are here"],
  ["Maintainer", "Also decides who is in the team"],
] as const;

function WhoMayDoWhat() {
  return (
    <section className="panel" aria-labelledby="may">
      <div className="head">
        <h2 id="may">Who may do what</h2>
      </div>
      <dl className="lines lines-tall">
        {MAY.map(([role, what]) => (
          <div key={role}>
            <dt>{role}</dt>
            <dd>{what}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
