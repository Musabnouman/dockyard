/** A pretend Dockyard: Mia, their team Payments, and what happened in it. */

import { vi } from "vitest";
import * as api from "../src/api";

export const ago = (days: number) => new Date(Date.now() - days * 864e5).toISOString();

export const refuse = (status: number) => new api.ApiProblem(status);

export const person = (name: string, role: api.Role, has_signed_in = true): api.Member => ({
  user_id: `id-of-${name}`,
  email: `${name.toLowerCase()}@example.com`,
  display_name: name,
  role,
  has_signed_in,
  since: ago(30),
});

const who = (name: string): api.Person => ({ id: `id-of-${name}`, name });

let changes = 0;
export function happened(
  actor: string,
  action: api.Action,
  whom: string | null = null,
  more: Partial<api.Change> = {},
): api.Change {
  changes += 1;
  return {
    id: 1000 - changes,
    at: ago(1),
    action,
    actor: who(actor),
    team_slug: "payments",
    team_name: "Payments",
    person: whom === null ? null : who(whom),
    old_role: null,
    new_role: null,
    ...more,
  };
}

/** What the pretend API answers. Tests change it, also while a page is open. */
export const world = {} as {
  me: api.Me;
  team: api.TeamDetail;
  others: api.TeamSummary[];
  latest: api.Change[];
  weeks: api.Week[];
};

/** Mia signs in, and is in Payments with this role. */
export function mia(role: api.Role | null, { admin = false } = {}) {
  const rest = [person("Dev", "developer"), person("Max", "maintainer")];
  const facts = { slug: "payments", name: "Payments", color: 5, created_at: ago(90) };
  world.me = {
    id: "id-of-Mia",
    email: "mia@example.com",
    display_name: "Mia",
    is_platform_admin: admin,
    teams: role ? [{ ...facts, role }] : [],
  };
  world.team = {
    ...facts,
    my_role: role,
    has_maintainer: true,
    created_by: who("Ada"),
    members: role ? [...rest, person("Mia", role)] : rest,
  };
}

export const members = (keep: (member: api.Member) => boolean) => {
  world.team = { ...world.team, members: world.team.members.filter(keep) };
  world.team.has_maintainer = world.team.members.some(({ role }) => role === "maintainer");
};

export function summary(team: api.TeamDetail): api.TeamSummary {
  const number = (role: api.Role) => team.members.filter((one) => one.role === role).length;
  return {
    ...team,
    people: team.members.length,
    faces: team.members.map(({ display_name }) => display_name).slice(0, 4),
    maintainers: number("maintainer"),
    developers: number("developer"),
    viewers: number("viewer"),
    last_change: ago(1),
    lost_maintainer: null,
  };
}

const FIRST_DAYS = ["10-30", "11-06", "11-13", "11-20", "11-27", "12-04", "12-11", "12-18"];
const LAST_DAYS = ["11-05", "11-12", "11-19", "11-26", "12-03", "12-10", "12-17", "12-24"];

export function startAgain() {
  sessionStorage.clear();
  localStorage.clear();
  document.documentElement.className = "night";
  mia("maintainer");
  world.others = [];
  world.latest = [happened("Ada", "role_changed", "Max", { new_role: "maintainer" })];
  world.weeks = FIRST_DAYS.map((day, i) => ({
    first_day: `2026-${day}`,
    last_day: `2026-${LAST_DAYS[i]}`,
    changes: [],
  }));
  world.weeks[0]?.changes.push({ team: "payments", action: "member_added", count: 1 });
  world.weeks[7]?.changes.push({ team: "payments", action: "member_added", count: 2 });
  world.weeks[7]?.changes.push({ team: "payments", action: "role_changed", count: 1 });

  const teams = () => [summary(world.team), ...world.others].filter(({ slug }) => slug !== "");
  vi.mocked(api.getMe).mockImplementation(async () => world.me);
  vi.mocked(api.getTeams).mockImplementation(async () => teams());
  vi.mocked(api.getTeam).mockImplementation(async () => world.team);
  vi.mocked(api.getChanges).mockImplementation(async () => world.latest);
  vi.mocked(api.getOverview).mockImplementation(async () => ({
    people: world.team.members.length,
    waiting: world.team.members
      .filter(({ has_signed_in }) => !has_signed_in)
      .map(({ display_name }) => ({ name: display_name, teams: [world.team.name] })),
    teams: teams(),
    weeks: world.weeks,
  }));
  vi.mocked(api.getServices).mockImplementation(async () => ({
    version: "1",
    environment: "test",
    running_since: ago(3),
    database_ms: 2,
    sign_in_ms: 30,
  }));
  // Any change a test did not prepare for fails loudly instead of reaching for a real API.
  for (const change of [api.createTeam, api.setMember, api.removeMember, api.signOut]) {
    vi.mocked(change).mockRejectedValue(new Error("unexpected change"));
  }
}

/** Nobody has created a team yet, or nobody has added Mia to one. */
export function noTeams() {
  world.team = { ...world.team, slug: "", members: [] };
}
