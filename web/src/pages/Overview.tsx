import { type ReactNode, type Ref, useMemo, useRef } from "react";
import { Link, useLoaderData, useNavigate } from "react-router";
import type { Change, Overview, TeamSummary } from "../api";
import { Big } from "../components/Big";
import { Changes } from "../components/Changes";
import { Feed } from "../components/Feed";
import { Glide, GlideRow } from "../components/Glide";
import { Icon } from "../components/Icon";
import { Crate, Face } from "../components/Mark";
import { Page } from "../components/Page";
import { Tip } from "../components/Tip";
import type { loadOverview } from "../loaders";
import { useHealth, useOpen, useShell } from "../shell";
import { count, list, Sentence, When } from "../words";
import { cargoOf, needyOf } from "../yard/views";
import { Yard } from "../yard/Yard";

export function OverviewPage() {
  const { overview, latest } = useLoaderData<typeof loadOverview>();
  const { teams, waiting, weeks } = overview;
  const needs = useNeeds(teams);
  const admin = useShell()?.me.is_platform_admin;
  const open = useOpen();
  const navigate = useNavigate();
  const words = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const cargo = useMemo(() => cargoOf(teams), [teams]);
  const needy = useMemo(() => needyOf(teams), [teams]);
  const newTeam = admin && (
    <button type="button" className="button button-quiet" onClick={() => open("new-team")}>
      <Icon name="plus" width={2} />
      <span>New team</span>
    </button>
  );

  if (teams.length === 0) {
    return (
      <Page title="Overview" actions={newTeam} yard={<Yard look="nothing" words={words} />}>
        <section className="hero hero-whole">
          <Headline teams={teams} latest={latest} needs={needs} ref={words} />
        </section>
      </Page>
    );
  }
  return (
    <Page
      title="Overview"
      actions={newTeam}
      light={needs === 0 ? undefined : "var(--warn)"}
      yard={
        <Yard
          look="all"
          cargo={cargo}
          needy={needy}
          words={words}
          below={board}
          about={(slug) => peopleOf(teams.find((team) => team.slug === slug))}
          onPick={(slug) => navigate(`/teams/${slug}`)}
        />
      }
    >
      <section className="hero">
        <Headline teams={teams} latest={latest} needs={needs} ref={words} />
      </section>
      <div className="board" ref={board}>
        <div className="col">
          <Changes weeks={weeks} teams={teams} />
          <Teams teams={teams} people={overview.people} />
        </div>
        <div className="col col-side">
          <section className="panel latest" aria-labelledby="latest">
            <div className="head">
              <h2 id="latest">Latest</h2>
            </div>
            <Feed changes={latest} />
            <Link className="more" to="/activity">
              See all activity
            </Link>
          </section>
          <Services />
          {waiting.length > 0 && <Waiting waiting={waiting} />}
        </div>
      </div>
    </Page>
  );
}

const peopleOf = (team?: TeamSummary) => team && count(team.people, "person", "people");

/** How many things need somebody: teams without a maintainer, and a sign-in service that is silent. */
function useNeeds(teams: TeamSummary[]): number | null {
  const health = useHealth();
  if (health === "silent") return null; // nobody can tell
  return needyOf(teams).length + (health?.sign_in_ms === null ? 1 : 0);
}

type HeadlineProps = {
  teams: TeamSummary[];
  latest: Change[];
  needs: number | null;
  ref: Ref<HTMLDivElement>;
};

/** How many things need somebody, and the most urgent of them. */
function Headline({ teams, latest, needs, ref }: HeadlineProps) {
  const [title, text, action] = useHeadline(teams, latest);
  const admin = useShell()?.me.is_platform_admin;
  return (
    <div className="say" ref={ref}>
      {teams.length > 0 && (
        <Big number={needs}>
          {needs === 1 ? "thing needs" : "things need"}
          {"\n"}
          {admin || needs === 0 ? "you" : "an admin"}
        </Big>
      )}
      <h1>{title}</h1>
      <p>{text}</p>
      {action && <div className="row">{action}</div>}
    </div>
  );
}

function useHeadline(teams: TeamSummary[], latest: Change[]): [string, ReactNode, ReactNode?] {
  const me = useShell()?.me;
  const admin = me?.is_platform_admin;
  const health = useHealth();
  const open = useOpen();

  if (health === "silent") {
    return [
      "Dockyard does not answer",
      "What you see here may be out of date. This page asks again every minute.",
    ];
  }
  if (health && health.sign_in_ms === null) {
    return [
      "The sign-in service is silent",
      "Whoever is signed in can go on working. Nobody else gets in until it answers again.",
    ];
  }
  if (teams.length === 0) {
    if (!admin)
      return ["You are not in a team yet", `Ask a maintainer of your team to add ${me?.email}.`];
    return [
      "Create the first team",
      "People get into Dockyard by being added to a team. Its container then stands here.",
      <button key="new" type="button" className="button" onClick={() => open("new-team")}>
        <Icon name="plus" width={2} />
        New team
      </button>,
    ];
  }

  const alone = teams.filter((team) => !team.has_maintainer);
  const [first, second] = alone;
  if (first) {
    const lost = second ? null : first.lost_maintainer;
    const names = alone.length <= 3 ? list(alone.map(({ name }) => name)) : "these teams";
    return [
      second ? `${alone.length} teams have no maintainer` : `${first.name} has no maintainer`,
      <>
        {lost && (
          <>
            <Sentence change={lost} me={me} here /> <When at={lost.at} inSentence />.{" "}
          </>
        )}
        Until someone else is maintainer, only platform admins can change who is in{" "}
        {second ? names : "the team"}.
      </>,
      <Link
        key="go"
        className={admin ? "button" : "button button-quiet"}
        to={`/teams/${first.slug}`}
      >
        {admin ? "Choose a maintainer" : `Go to ${first.name}`}
      </Link>,
    ];
  }

  const [last] = latest;
  const covered =
    teams.length === 1
      ? `${teams[0]?.name} has a maintainer.`
      : `${admin ? "Every team" : "Each of your teams"} has a maintainer.`;
  return [
    "Nothing needs you",
    <>
      {covered}{" "}
      {last && (
        <>
          The last change was <When at={last.at} inSentence />.
        </>
      )}
    </>,
    <Link key="log" className="button button-quiet" to="/activity">
      See all activity
    </Link>,
  ];
}

const ROLES = ["maintainer", "developer", "viewer"] as const;

function Teams({ teams, people }: { teams: TeamSummary[]; people: number }) {
  return (
    <section className="panel teams" aria-labelledby="teams">
      <div className="head">
        <h2 id="teams">
          {count(teams.length, "team")}, {count(people, "person", "people")}
        </h2>
        <ul className="legend" aria-label="Shades">
          {ROLES.map((role) => (
            <li key={role}>
              <i className={`role role-${role}`} />
              {role.charAt(0).toUpperCase() + role.slice(1)}
            </li>
          ))}
        </ul>
      </div>
      <div className="tr th" aria-hidden="true">
        <span>Team</span>
        <span>People</span>
        <span>Roles</span>
        <span>Last change</span>
      </div>
      <Glide>
        <ul>
          {teams.map((team) => (
            <li key={team.slug}>
              <GlideRow value={team.slug}>
                <Link className="tr" to={`/teams/${team.slug}`}>
                  <span className="name">
                    <Crate color={team.color} />
                    <span>{team.name}</span>
                  </span>
                  <Faces team={team} />
                  <RoleBar team={team} />
                  <span className="dim last-change">
                    {team.last_change && (
                      <>
                        <span className="for-screen-readers">changed </span>
                        <When at={team.last_change} />
                      </>
                    )}
                  </span>
                </Link>
              </GlideRow>
            </li>
          ))}
        </ul>
      </Glide>
    </section>
  );
}

function Faces({ team }: { team: TeamSummary }) {
  return (
    <span className="faces">
      {team.faces.map((name, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: two people can have the same name
        <Tip key={i} text={name}>
          <Face name={name} />
        </Tip>
      ))}
      <span>
        {team.people}
        <span className="unit">{team.people === 1 ? " person" : " people"}</span>
      </span>
    </span>
  );
}

function RoleBar({ team }: { team: TeamSummary }) {
  if (!team.has_maintainer) {
    return (
      <span className="note">
        <Icon name="triangle-alert" width={2} className="warn" />
        No maintainer
      </span>
    );
  }
  const numbers = {
    maintainer: team.maintainers,
    developer: team.developers,
    viewer: team.viewers,
  };
  const parts = ROLES.filter((role) => numbers[role] > 0);
  const words = parts.map((role) => count(numbers[role], role)).join(", ");
  return (
    <Tip text={words}>
      <span className="role-bar" role="img" aria-label={words}>
        {parts.map((role) => (
          <i key={role} className={`role role-${role}`} style={{ flexGrow: numbers[role] }} />
        ))}
      </span>
    </Tip>
  );
}

function Services() {
  const health = useHealth();
  const known = health !== null && health !== "silent" ? health : null;
  const ms = (time: number) => `answers in ${Math.max(1, Math.round(time))} ms`;
  const rows: [string, string | null][] = [
    ["Dockyard", health === "silent" ? null : known ? upSince(known.running_since) : ""],
    ["Database", health === "silent" ? "" : known ? ms(known.database_ms) : ""],
    ["Sign-in service", known ? (known.sign_in_ms === null ? null : ms(known.sign_in_ms)) : ""],
  ];
  return (
    <section className="panel services" aria-labelledby="services">
      <div className="head">
        <h2 id="services">Services</h2>
        <span className="sub">asked every minute</span>
      </div>
      <ul className="lines">
        {rows.map(([name, answer]) => (
          <li key={name}>
            {answer === null ? (
              <Icon name="triangle-alert" width={2} className="warn" />
            ) : (
              <Icon name="circle-check" width={2} className={answer ? "good" : "dim"} />
            )}
            <b>{name}</b>
            <span>{answer ?? "does not answer"}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function upSince(start: string) {
  const minutes = Math.floor((Date.now() - new Date(start).getTime()) / 60_000);
  if (minutes < 2) return "just started";
  if (minutes < 120) return `running for ${minutes} minutes`;
  const hours = Math.floor(minutes / 60);
  return `running for ${hours < 48 ? `${hours} hours` : `${Math.floor(hours / 24)} days`}`;
}

const MOST_WAITING = 5;

function Waiting({ waiting }: { waiting: Overview["waiting"] }) {
  const more = waiting.length - MOST_WAITING;
  return (
    <section className="panel waiting" aria-labelledby="waiting">
      <div className="head">
        <h2 id="waiting">Waiting for a first sign-in</h2>
      </div>
      <ul className="feed">
        {waiting.slice(0, MOST_WAITING).map((person, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two people can have the same name
          <li key={i} className="feed-line">
            <Face name={person.name} />
            <p>
              <b>{person.name}</b>
              <small>{list(person.teams)}</small>
            </p>
          </li>
        ))}
        {more > 0 && <li className="feed-line sub">and {count(more, "other")}</li>}
      </ul>
    </section>
  );
}
