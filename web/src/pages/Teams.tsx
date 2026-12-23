import { type FormEvent, useState } from "react";
import { Link, useLoaderData } from "react-router";
import { createTeam, type Team } from "../api";
import { Field, useFocusFirstError } from "../components/Field";
import { Hoist } from "../components/Hoist";
import { Page, useMe } from "../components/Page";
import { roleName } from "../components/RoleChoice";
import { Sea } from "../components/Sea";
import { callSign } from "../flags";
import type { loadTeams } from "../loaders";
import { suggestAddress, TEAM_ADDRESS } from "../rules";
import { useSay } from "../status";
import { useSave } from "../useSave";

export function TeamsPage() {
  const teams = useLoaderData<typeof loadTeams>();
  const me = useMe();
  const admin = me?.is_platform_admin;
  return (
    <Page
      title="Teams"
      about={admin ? "You are a platform admin, so you see every team." : "The teams you are in."}
      below={!admin && teams.length === 0 && <Sea />}
    >
      <div className="columns">
        {teams.length > 0 ? (
          <ul className="rows" aria-label="Teams">
            {teams.map((team) => (
              <TeamRow key={team.slug} team={team} />
            ))}
          </ul>
        ) : (
          <p className="empty">
            {admin
              ? "There are no teams yet. Create the first one here."
              : `You are not in a team yet. Ask a maintainer of your team to add ${me?.email}.`}
          </p>
        )}
        {admin && <CreateTeam />}
      </div>
    </Page>
  );
}

function TeamRow({ team }: { team: Team }) {
  return (
    <li className="team-row">
      <Hoist address={team.slug} layout="row" travelling />
      <Link to={`/teams/${team.slug}`}>{team.name}</Link>
      <span className="muted">{team.my_role ? roleName(team.my_role) : "Not a member"}</span>
    </li>
  );
}

function CreateTeam() {
  const say = useSay();
  const { save, busy } = useSave();
  const [name, setName] = useState("");
  const [typedAddress, setTypedAddress] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ name?: string; address?: string }>({});
  const form = useFocusFirstError(errors);

  const address = typedAddress ?? suggestAddress(name); // follows the name until edited by hand
  const flags = callSign(address);

  function submit(event: FormEvent) {
    event.preventDefault();
    const nameError = name.trim() ? undefined : "Give the team a name.";
    const addressError = TEAM_ADDRESS.test(address)
      ? undefined
      : "Use 3 to 40 lowercase letters, digits and dashes. Start with a letter, do not end with a dash.";
    setErrors({ name: nameError, address: addressError });
    if (nameError || addressError) return;

    const page = `/teams/${address}`;
    save({
      change: () => createTeam({ slug: address, name }),
      leadsTo: page,
      done: (team) => say(`Created ${team.name}. Now add its first maintainer.`, "good", page),
      problems: {
        409: () => setErrors({ address: "Another team already has this address." }),
      },
    });
  }

  return (
    <form className="side-form" ref={form} onSubmit={submit} noValidate>
      <h2>Create a team</h2>
      <Field
        label="Name"
        value={name}
        maxLength={100}
        error={errors.name}
        onChange={(event) => setName(event.target.value)}
      />
      <Field
        label="Address"
        hint="Part of the team's links. It cannot be changed later."
        value={address}
        maxLength={40}
        autoCapitalize="none"
        error={errors.address}
        onChange={(event) => setTypedAddress(event.target.value.toLowerCase())}
      />
      <div className="flag-preview">
        <Hoist address={address} layout="row" moving />
        <p className="hint">
          {flags.length > 0
            ? `Flies ${flags.join(", ").toUpperCase()}, from its address.`
            : "Its flags appear here as you type."}
        </p>
      </div>
      <button type="submit" className="button button-main" aria-disabled={busy}>
        {busy ? "Creating" : "Create team"}
      </button>
    </form>
  );
}
