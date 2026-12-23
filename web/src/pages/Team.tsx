import { type FormEvent, type RefObject, useEffect, useRef, useState } from "react";
import { useLoaderData } from "react-router";
import { type Member, type Role, removeMember, setMember, type TeamDetail } from "../api";
import { Field, useFocusFirstError, Warning } from "../components/Field";
import { Glide } from "../components/Glide";
import { Page, useMe } from "../components/Page";
import { RoleChoice, roleName } from "../components/RoleChoice";
import type { loadTeam } from "../loaders";
import { EMAIL } from "../rules";
import { useSay } from "../status";
import { useSave } from "../useSave";

export function TeamPage() {
  const team = useLoaderData<typeof loadTeam>();
  const me = useMe();
  const heading = useRef<HTMLHeadingElement>(null);
  const [opened, setOpened] = useState<string | null>(null); // one member at a time
  // Only decides which controls to show. The API decides what is allowed, on every request.
  const mayChange = me?.is_platform_admin || team.my_role === "maintainer";
  return (
    <Page
      title={team.name}
      flags={team.slug}
      about={
        team.my_role
          ? `You are a ${team.my_role} here.`
          : "You are not a member. You see this team because you are a platform admin."
      }
    >
      <Glide className="columns">
        <section>
          <h2 ref={heading} tabIndex={-1}>
            Members
          </h2>
          {!mayChange && <p className="muted">{whoCanHelp(team)}</p>}
          {team.members.length > 0 ? (
            <ul className="rows" aria-label="Members">
              {team.members.map((member) => (
                <MemberRow
                  key={member.user_id}
                  team={team}
                  member={member}
                  mayChange={mayChange}
                  heading={heading}
                  open={opened === member.user_id}
                  onToggle={(open) =>
                    // Closing after a save must not close a row that was opened in the meantime.
                    setOpened((now) =>
                      open ? member.user_id : now === member.user_id ? null : now,
                    )
                  }
                />
              ))}
            </ul>
          ) : (
            <p className="empty">Nobody is in this team yet. Start with a maintainer.</p>
          )}
        </section>
        {mayChange && <AddMember team={team} />}
      </Glide>
    </Page>
  );
}

function whoCanHelp({ members }: TeamDetail) {
  const names = members.filter((m) => m.role === "maintainer").map((m) => m.display_name);
  if (names.length === 0) return "This team has no maintainer. A platform admin can change it.";
  return `To change who is in this team, ask ${new Intl.ListFormat("en", { type: "disjunction" }).format(names)}.`;
}

type RowProps = {
  team: TeamDetail;
  member: Member;
  mayChange?: boolean;
  heading: RefObject<HTMLHeadingElement | null>;
  open: boolean;
  onToggle: (open: boolean) => void;
};

function MemberRow({ team, member, mayChange, heading, open, onToggle }: RowProps) {
  const isMe = useMe()?.email === member.email;
  const row = useRef<HTMLLIElement>(null);
  const changeButton = useRef<HTMLButtonElement>(null);

  /** Closing takes the keyboard back to the button, or to the heading if the button is gone. */
  function close(buttonStays: boolean) {
    // Saving takes a moment, and the person may have moved on: never pull them back here.
    const focused = document.activeElement;
    const isHere = focused === document.body || row.current?.contains(focused);
    onToggle(false);
    if (isHere) (buttonStays ? changeButton : heading).current?.focus();
  }

  return (
    <li className={open ? "member member-open" : "member"} ref={row} data-glide>
      <div className="member-line">
        <div className="person">
          <strong>
            {member.display_name}
            {isMe && " (you)"}
          </strong>
          <span className="muted">{member.email}</span>
          {!member.has_signed_in && <span className="muted">Has not signed in yet</span>}
        </div>
        <span>{roleName(member.role)}</span>
        {mayChange && (
          <button
            type="button"
            className="button button-quiet"
            ref={changeButton}
            aria-expanded={open}
            aria-label={`Change ${member.display_name}`}
            onClick={() => onToggle(!open)}
          >
            Change
          </button>
        )}
      </div>
      {open && <EditMember team={team} member={member} isMe={isMe} onClose={close} />}
    </li>
  );
}

type EditProps = {
  team: TeamDetail;
  member: Member;
  isMe: boolean;
  onClose: (buttonStays: boolean) => void;
};

function EditMember({ team, member, isMe, onClose }: EditProps) {
  const say = useSay();
  const admin = useMe()?.is_platform_admin;
  const aboutMyself = isMe && !admin; // an admin keeps control of every team anyway
  const { save, busy } = useSave();
  const [role, setRole] = useState<Role>(member.role);
  const [removing, setRemoving] = useState(false);
  const panel = useRef<HTMLFormElement>(null);
  const who = member.display_name;

  // The panel opens, and turns into a question, under the person's hands: bring the focus along.
  // biome-ignore lint/correctness/useExhaustiveDependencies: "removing" swaps the panel's content
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>("input:checked, button")?.focus();
  }, [removing]);

  const maintainers = team.members.filter((m) => m.role === "maintainer");
  const isLastMaintainer = member.role === "maintainer" && maintainers.length === 1;
  const losesControl = removing || role !== "maintainer";
  const warnings = [
    aboutMyself && removing && "You lose access at once. Only a maintainer can add you again.",
    aboutMyself && !removing && losesControl && "You cannot undo this yourself.",
    isLastMaintainer &&
      losesControl &&
      `${team.name} will have no maintainer. Only a platform admin can then change the team.`,
  ].filter(Boolean);

  function saveRole(event: FormEvent) {
    event.preventDefault();
    save({
      change: () => setMember(team.slug, { email: member.email, role }),
      done: () => {
        say(`${who} is now a ${role} in ${team.name}.`);
        onClose(!(aboutMyself && losesControl));
      },
    });
  }

  function remove() {
    save({
      change: () => removeMember(team.slug, member.user_id),
      // Without this, the page would try to show me a team I may no longer see.
      leadsTo: aboutMyself ? "/" : undefined,
      done: () => {
        say(`Removed ${who} from ${team.name}.`, "good", aboutMyself ? "/" : undefined);
        onClose(false);
      },
      problems: {
        404: () => {
          say(`${who} was already removed from ${team.name}.`);
          onClose(false);
        },
      },
    });
  }

  return (
    <form className="member-panel" ref={panel} onSubmit={saveRole}>
      {removing ? (
        <p>
          Remove {who} from {team.name}?
        </p>
      ) : (
        <RoleChoice legend={`Role in ${team.name}`} value={role} onChange={setRole} />
      )}
      {warnings.length > 0 && (
        <p className="error" role="alert">
          <Warning /> {warnings.join(" ")}
        </p>
      )}
      {removing ? (
        <div className="buttons">
          <button type="button" className="button button-quiet" onClick={() => setRemoving(false)}>
            Keep {who}
          </button>
          <button
            type="button"
            className="button button-danger"
            aria-disabled={busy}
            onClick={remove}
          >
            {busy ? "Removing" : `Remove ${who}`}
          </button>
        </div>
      ) : (
        <div className="buttons">
          <button type="submit" className="button button-main" aria-disabled={busy}>
            {busy ? "Saving" : "Save role"}
          </button>
          <button type="button" className="button button-quiet" onClick={() => onClose(true)}>
            Cancel
          </button>
          <button
            type="button"
            className="button button-quiet button-leads-to-danger"
            onClick={() => setRemoving(true)}
          >
            Remove from team
          </button>
        </div>
      )}
    </form>
  );
}

function AddMember({ team }: { team: TeamDetail }) {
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
      setErrors({
        email: `${existing.display_name} is already in ${team.name}. Change their role in the list.`,
      });
      return;
    }
    if (!EMAIL.test(address)) {
      setErrors({ email: "Enter an email address, such as name@example.com." });
      return;
    }
    setErrors({});
    save({
      change: () => setMember(team.slug, { email: address, role }),
      done: () => {
        say(`Added ${address} to ${team.name} as a ${role}.`);
        setEmail("");
        setRole("viewer");
        form.current?.querySelector("input")?.focus();
      },
    });
  }

  return (
    <form className="side-form" ref={form} onSubmit={submit} noValidate data-glide>
      <h2>Add someone</h2>
      <Field
        label="Email"
        hint="The address they sign in with. They do not need to have used Dockyard before."
        type="email"
        autoCapitalize="none"
        value={email}
        error={errors.email}
        onChange={(event) => setEmail(event.target.value)}
      />
      <RoleChoice legend="Role" value={role} onChange={setRole} />
      <button type="submit" className="button button-main" aria-disabled={busy}>
        {busy ? "Adding" : `Add to ${team.name}`}
      </button>
    </form>
  );
}
