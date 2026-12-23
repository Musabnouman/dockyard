/** The pages in a real browser, with a pretend API: every situation in milliseconds. */

import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import * as api from "../src/api";
import { loadTeam } from "../src/loaders";
import { routes } from "../src/routes";
import "../src/styles.css";

vi.mock("../src/api", { spy: true });

const person = (name: string, role: api.Role, has_signed_in = true): api.Member => ({
  user_id: `id-of-${name}`,
  email: `${name.toLowerCase()}@example.com`,
  display_name: name,
  role,
  has_signed_in,
});

let me: api.Me;
let team: api.TeamDetail;

/** Pretend to be Mia, who is in Payments with the given role. */
function mia(role: api.Role | null, { admin = false } = {}) {
  me = { email: "mia@example.com", display_name: "Mia", is_platform_admin: admin, teams: [] };
  const others = [person("Dev", "developer"), person("Max", "maintainer")];
  team = {
    slug: "payments",
    name: "Payments",
    my_role: role,
    members: role ? [...others, person("Mia", role)] : others,
  };
}

beforeEach(() => {
  sessionStorage.clear();
  mia("maintainer");
  vi.mocked(api.getMe).mockImplementation(async () => me);
  vi.mocked(api.getTeams).mockImplementation(async () => [team]);
  vi.mocked(api.getTeam).mockImplementation(async () => team);
  // Any change a test did not prepare for fails loudly instead of reaching for a real API.
  for (const change of [api.createTeam, api.setMember, api.removeMember, api.signOut]) {
    vi.mocked(change).mockRejectedValue(new Error("unexpected change"));
  }
});

const open = (address: string) =>
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [address] })} />);

const refuse = (status: number) => new api.ApiProblem(status);

// Signing in

test.each([
  ["cancelled", "Signing in was cancelled."],
  ["not-invited", "no invitation to Dockyard"],
  ["Call 555-0100 now", "could not confirm who you are"],
  ["constructor", "could not confirm who you are"], // a word every JavaScript object knows
])("the sign-in page explains %j in its own words", async (code, sentence) => {
  vi.mocked(api.getMe).mockRejectedValue(refuse(401));
  const page = await open(`/sign-in?problem=${encodeURIComponent(code)}`);
  await expect.element(page.getByRole("alert")).toMatchTextContent(sentence);
  expect(document.body.textContent).not.toContain(code === "cancelled" ? "?" : code);
});

test("a session that ended leads to the sign-in page and back to the same team", async () => {
  vi.mocked(api.getTeam).mockRejectedValueOnce(refuse(401));
  vi.mocked(api.getMe).mockRejectedValue(refuse(401));
  const first = await open("/teams/payments");
  await expect.element(first.getByRole("link", { name: "Sign in" })).toBeVisible();
  await first.unmount();

  vi.mocked(api.getMe).mockResolvedValue(me);
  const second = await open("/"); // where signing in ends
  await expect.element(second.getByRole("heading", { name: "Payments" })).toBeVisible();
  await second.unmount();

  const third = await open("/"); // only once: the home page is reachable again
  await expect.element(third.getByRole("heading", { name: "Teams" })).toBeVisible();
});

test("only our own team pages are remembered, never an address of another website", async () => {
  vi.mocked(api.getTeam).mockRejectedValue(refuse(401));
  for (const [path, remembered] of [
    ["/teams/payments", "/teams/payments"],
    ["//evil.example/teams/x", null],
  ]) {
    sessionStorage.clear();
    const request = new Request(`${window.location.origin}${path}`);
    await loadTeam({ request, params: { slug: "x" } } as never).catch(() => {});
    expect(Object.values(sessionStorage)).toEqual(remembered ? [remembered] : []);
  }
});

test("failing to sign out is said out loud, because the person would walk away", async () => {
  vi.mocked(api.signOut).mockRejectedValue(refuse(0));
  const page = await open("/");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect.element(page.getByRole("status")).toMatchTextContent("You are still signed in");
});

// Teams

test("somebody without a team learns whom to ask", async () => {
  vi.mocked(api.getTeams).mockResolvedValue([]);
  const page = await open("/");
  await expect.element(page.getByText(/add mia@example.com/)).toBeVisible();
  expect(page.getByRole("button", { name: "Create team" }).query()).toBeNull();
});

test("an admin creates a team; its address follows the name until it is edited", async () => {
  mia(null, { admin: true });
  vi.mocked(api.createTeam).mockResolvedValue({ slug: "zug", name: "Züge", my_role: null });
  const page = await open("/");
  const [name, address] = [page.getByLabelText("Name"), page.getByLabelText("Address")];
  await name.fill("Züge & Gleise");
  await expect.element(address).toHaveValue("zuge-gleise");
  await expect.element(page.getByText(/Flies Z, U, G/)).toBeVisible();
  await address.fill("ZUG");
  await name.fill("Züge");
  await expect.element(address).toHaveValue("zug");
  await page.getByRole("button", { name: "Create team" }).click();
  await expect.element(page.getByRole("status")).toMatchTextContent("Created Züge.");
  expect(api.createTeam).toHaveBeenCalledExactlyOnceWith({ slug: "zug", name: "Züge" });
  expect(api.getTeam).toHaveBeenLastCalledWith("zug");
  await expect.element(page.getByRole("main")).toHaveFocus();
});

test("an address that is taken is explained at the field, and nothing typed is lost", async () => {
  mia(null, { admin: true });
  vi.mocked(api.createTeam).mockRejectedValue(refuse(409));
  const page = await open("/");
  await page.getByLabelText("Name").fill("Payments");
  await page.getByRole("button", { name: "Create team" }).click();
  await expect.element(page.getByText("Another team already has this address.")).toBeVisible();
  await expect.element(page.getByLabelText("Address")).toHaveFocus();
  await expect.element(page.getByLabelText("Address")).toHaveValue("payments");
});

test("a team without a name or with an impossible address is never sent", async () => {
  mia(null, { admin: true });
  const page = await open("/");
  await page.getByLabelText("Address").fill("-x");
  await page.getByRole("button", { name: "Create team" }).click();
  await expect.element(page.getByText("Give the team a name.")).toBeVisible();
  await expect.element(page.getByText(/Use 3 to 40 lowercase letters/)).toBeVisible();
  await expect.element(page.getByLabelText("Name")).toHaveFocus();
  expect(api.createTeam).not.toHaveBeenCalled();
});

// Members

test.each(["viewer", "developer"] as const)(
  "a %s sees who can change the team, and no controls",
  async (role) => {
    mia(role);
    const page = await open("/teams/payments");
    await expect.element(page.getByText("To change who is in this team, ask Max.")).toBeVisible();
    expect(page.getByRole("button", { name: /Change|Add/ }).query()).toBeNull();
  },
);

test("a maintainer adds somebody, by default with the role that can do least", async () => {
  vi.mocked(api.setMember).mockResolvedValue(person("New", "viewer", false));
  const page = await open("/teams/payments");
  await page.getByLabelText("Email").fill(" New@Example.com ");
  await page.getByRole("button", { name: "Add to Payments" }).click();
  await expect
    .element(page.getByRole("status"))
    .toMatchTextContent("Added new@example.com to Payments as a viewer.");
  expect(api.setMember).toHaveBeenCalledExactlyOnceWith("payments", {
    email: "new@example.com",
    role: "viewer",
  });
  await expect.element(page.getByLabelText("Email")).toHaveValue(""); // ready for the next one
  await expect.element(page.getByLabelText("Email")).toHaveFocus();
});

test.each([
  ["DEV@example.com", "Dev is already in Payments."], // would silently change Dev's role
  ["dev", "Enter an email address"],
  ["", "Enter an email address"],
])("adding %j is stopped before it is sent", async (email, sentence) => {
  const page = await open("/teams/payments");
  await page.getByLabelText("Email").fill(email);
  await page.getByRole("button", { name: "Add to Payments" }).click();
  await expect.element(page.getByText(sentence, { exact: false })).toBeVisible();
  await expect.element(page.getByLabelText("Email")).toHaveFocus();
  expect(api.setMember).not.toHaveBeenCalled();
});

test("changing a role shows the current one, saves the new one and returns the focus", async () => {
  vi.mocked(api.setMember).mockImplementation(async (_, { role }) => person("Dev", role));
  const page = await open("/teams/payments");
  await page.getByRole("button", { name: "Change Dev" }).click();
  const choices = page.getByRole("group", { name: "Role in Payments" });
  await expect.element(choices.getByRole("radio", { name: "Developer" })).toHaveFocus();
  await userEvent.keyboard("{ArrowUp}");
  await page.getByRole("button", { name: "Save role" }).click();
  await expect
    .element(page.getByRole("status"))
    .toMatchTextContent("Dev is now a viewer in Payments.");
  expect(api.setMember).toHaveBeenCalledExactlyOnceWith("payments", {
    email: "dev@example.com",
    role: "viewer",
  });
  await expect.element(page.getByRole("button", { name: "Change Dev" })).toHaveFocus();
});

test("work inside a page never waits for an animation", async () => {
  // While the browser prepares a page transition, React ignores every key and click, and the
  // browser would send a form by itself. So they are only for going from one page to another.
  const transitions = vi.spyOn(document, "startViewTransition");
  vi.mocked(api.setMember).mockImplementation(async (_team, { email, role }) => {
    team = { ...team, members: [person("New", role), ...team.members] };
    return { ...person("New", role), email };
  });
  vi.mocked(api.removeMember).mockImplementation(async () => {
    team = { ...team, members: team.members.filter(({ display_name }) => display_name !== "Dev") };
  });
  const page = await open("/teams/payments");
  await expect.element(page.getByRole("heading", { name: "Payments" })).toBeVisible();
  transitions.mockClear();

  await page.getByLabelText("Email").fill("new@example.com");
  await page.getByRole("button", { name: "Add to Payments" }).click();
  await expect.element(page.getByRole("button", { name: "Change New" })).toBeVisible();
  await page.getByRole("button", { name: "Change Dev" }).click();
  await page.getByRole("button", { name: "Remove from team" }).click();
  await page.getByRole("button", { name: "Remove Dev" }).click();
  await expect.element(page.getByText("dev@example.com")).not.toBeInTheDocument();
  expect(transitions).not.toHaveBeenCalled();
});

test("opening one member closes the other", async () => {
  const page = await open("/teams/payments");
  await page.getByRole("button", { name: "Change Dev" }).click();
  await page.getByRole("button", { name: "Change Max" }).click();
  await expect
    .element(page.getByRole("button", { name: "Change Max" }))
    .toHaveAttribute("aria-expanded", "true");
  await expect
    .element(page.getByRole("button", { name: "Change Dev" }))
    .toHaveAttribute("aria-expanded", "false");
  expect(page.getByRole("button", { name: "Remove from team" }).elements()).toHaveLength(1);
});

test("a save that finishes late does not pull the person back", async () => {
  let finish = () => {};
  vi.mocked(api.setMember).mockImplementation(
    () => new Promise((resolve) => (finish = () => resolve(person("Dev", "developer")))),
  );
  const page = await open("/teams/payments");
  await page.getByRole("button", { name: "Change Dev" }).click();
  await page.getByRole("button", { name: "Save role" }).click();
  await page.getByLabelText("Email").click(); // already busy with the next person
  finish();
  await expect.element(page.getByRole("status")).toMatchTextContent("Dev is now a developer");
  await expect.element(page.getByLabelText("Email")).toHaveFocus();
});

test("removing asks first, starting on the harmless answer", async () => {
  vi.mocked(api.removeMember).mockResolvedValue(undefined);
  const page = await open("/teams/payments");
  await page.getByRole("button", { name: "Change Dev" }).click();
  await page.getByRole("button", { name: "Remove from team" }).click();
  await expect.element(page.getByRole("button", { name: "Keep Dev" })).toHaveFocus();
  expect(api.removeMember).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "Remove Dev" }).click();
  await expect.element(page.getByRole("status")).toMatchTextContent("Removed Dev from Payments.");
  expect(api.removeMember).toHaveBeenCalledExactlyOnceWith("payments", "id-of-Dev");
  await expect.element(page.getByRole("heading", { name: "Members" })).toHaveFocus();
});

test("leaving a team yourself is warned about and leads home", async () => {
  vi.mocked(api.removeMember).mockImplementation(async () => {
    vi.mocked(api.getTeam).mockRejectedValue(refuse(404)); // the team is now out of sight
  });
  const page = await open("/teams/payments");
  await page.getByRole("button", { name: "Change Mia" }).click();
  await page.getByRole("button", { name: "Remove from team" }).click();
  await expect.element(page.getByRole("alert")).toMatchTextContent("You lose access at once.");
  await page.getByRole("button", { name: "Remove Mia" }).click();
  await expect.element(page.getByRole("heading", { name: "Teams" })).toBeVisible();
  await expect.element(page.getByRole("status")).toMatchTextContent("Removed Mia from Payments.");
});

test("lowering the last maintainer is warned about, lowering one of two is not", async () => {
  const page = await open("/teams/payments");
  await page.getByRole("button", { name: "Change Max" }).click();
  await page.getByRole("group", { name: "Role in Payments" }).getByLabelText("Viewer").click();
  expect(page.getByRole("alert").query()).toBeNull();
  await page.unmount();

  mia(null, { admin: true }); // now Max is the only maintainer
  const again = await open("/teams/payments");
  await again.getByRole("button", { name: "Change Max" }).click();
  expect(again.getByRole("alert").query()).toBeNull(); // nothing chosen yet
  await again.getByRole("group", { name: "Role in Payments" }).getByLabelText("Viewer").click();
  await expect.element(again.getByRole("alert")).toMatchTextContent("will have no maintainer");
});

test("somebody else was faster: the page says so and refreshes", async () => {
  vi.mocked(api.removeMember).mockRejectedValue(refuse(404));
  const page = await open("/teams/payments");
  await page.getByRole("button", { name: "Change Dev" }).click();
  await page.getByRole("button", { name: "Remove from team" }).click();
  team = { ...team, members: team.members.filter(({ display_name }) => display_name !== "Dev") };
  await page.getByRole("button", { name: "Remove Dev" }).click();
  await expect.element(page.getByRole("status")).toMatchTextContent("Dev was already removed");
  await expect.element(page.getByText("dev@example.com")).not.toBeInTheDocument();
});

test("a second click while saving is ignored", async () => {
  let finish = () => {};
  vi.mocked(api.setMember).mockImplementation(
    () => new Promise((resolve) => (finish = () => resolve(person("New", "viewer")))),
  );
  const page = await open("/teams/payments");
  await page.getByLabelText("Email").fill("new@example.com");
  const button = page.getByRole("button", { name: "Add to Payments" });
  await button.click();
  await page.getByRole("button", { name: "Adding" }).click({ force: true });
  expect(api.setMember).toHaveBeenCalledOnce();
  finish();
  await expect.element(page.getByRole("status")).toMatchTextContent("Added new@example.com");
});

test.each([
  [0, "Dockyard did not answer."],
  [500, "Something failed inside Dockyard."],
])("when saving fails with %i, the typed address stays", async (status, sentence) => {
  vi.mocked(api.setMember).mockRejectedValue(refuse(status));
  const page = await open("/teams/payments");
  await page.getByLabelText("Email").fill("new@example.com");
  await page.getByRole("button", { name: "Add to Payments" }).click();
  await expect.element(page.getByRole("status")).toMatchTextContent(sentence);
  await expect.element(page.getByLabelText("Email")).toHaveValue("new@example.com");
});

test("losing the maintainer role while the page is open removes the controls", async () => {
  vi.mocked(api.setMember).mockRejectedValue(refuse(403));
  const page = await open("/teams/payments");
  await page.getByLabelText("Email").fill("new@example.com");
  mia("viewer");
  await page.getByRole("button", { name: "Add to Payments" }).click();
  await expect.element(page.getByRole("status")).toMatchTextContent("Your role no longer allows");
  await expect.poll(() => page.getByRole("button", { name: /Change|Add/ }).elements()).toEqual([]);
});

// Problems

test("a team that does not exist and a team of others look exactly the same", async () => {
  vi.mocked(api.getTeam).mockRejectedValue(refuse(404));
  const page = await open("/teams/secret-project");
  await expect.element(page.getByRole("heading", { name: "No such team" })).toBeVisible();
  expect(document.body.textContent).not.toContain("secret-project");
});

test("when the API is down, the page offers to try again", async () => {
  vi.mocked(api.getMe).mockRejectedValue(refuse(0));
  vi.mocked(api.getTeams).mockRejectedValue(refuse(0));
  const page = await open("/");
  await expect.element(page.getByRole("heading", { name: "No answer" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Try again" })).toBeVisible();
});
