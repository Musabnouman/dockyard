/** The pages in a real browser, with a pretend API: every situation in milliseconds. */

import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { page as browser, type Locator, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import * as api from "../src/api";
import { loadTeam } from "../src/loaders";
import { paint } from "../src/paints";
import { routes } from "../src/routes";
import type { View } from "../src/yard/scene";
import {
  ago,
  happened,
  members,
  mia,
  noTeams,
  person,
  refuse,
  startAgain,
  summary,
  world,
} from "./pretend";
import "../src/styles.css";

vi.mock("../src/api", { spy: true });
// Decoration needs a graphics chip. This stand-in only notes what the pages ask of the 3D yard.
const yard = vi.hoisted(() => {
  const asked = () => vi.fn();
  return {
    ...{ enter: asked(), show: asked(), leave: asked(), close: asked() },
    ...{ setNight: asked(), setDown: asked(), mark: asked(), at: asked(), lookAround: asked() },
    lost: new Promise<void>(() => {}),
  };
});
vi.mock("../src/yard/stage", () => ({ openStage: async () => yard }));
vi.mock("../src/goo/goo", () => ({ createGoo: () => null }));

beforeEach(() => {
  vi.clearAllMocks();
  startAgain();
});

const open = (address: string) =>
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [address] })} />);
type Page = Awaited<ReturnType<typeof open>>;

/** Pick something from a short list, such as somebody's role. */
async function choose(page: Page, list: string, option: string) {
  await page.getByRole("combobox", { name: list, exact: true }).click();
  await page.getByRole("option", { name: option }).click();
}

const says = (page: Page, sentence: string) =>
  expect.element(page.getByRole("status")).toMatchTextContent(sentence);

/** The one big number of a page and what it counts, such as "2 things need you". */
function bigNumber() {
  const [big, ...others] = document.querySelectorAll<HTMLElement>(".big");
  expect(others, "one number per page").toEqual([]);
  const number = big?.querySelector(".for-screen-readers") ?? big?.querySelector("b");
  const words = big?.lastElementChild?.textContent?.replace(/\s+/g, " ");
  return big && `${number?.textContent} ${words}`;
}
const lightOfThePage = () => document.documentElement.style.getPropertyValue("--ambient");

const controls = (page: Page) => [
  ...page.getByRole("combobox").elements(),
  ...page.getByRole("button", { name: /^(Add|Remove|Leave)/ }).elements(),
];

/** Lets the test decide when the API answers. */
function later<T>(answer: () => T) {
  const { promise, resolve } = Promise.withResolvers<T>();
  return { promise, finish: () => resolve(answer()) };
}

describe("signing in", () => {
  test.each([
    ["cancelled", "Signing in was cancelled."],
    ["not-invited", "nobody has added it to a team"],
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
    await expect.element(first.getByRole("link", { name: "Continue" })).toBeVisible();
    await first.unmount();

    vi.mocked(api.getMe).mockResolvedValue(world.me);
    const second = await open("/"); // where signing in ends
    await expect.element(second.getByRole("heading", { name: "Payments" })).toBeVisible();
    await second.unmount();

    const third = await open("/"); // only once: the overview is reachable again
    await expect.element(third.getByRole("heading", { name: "Nothing needs you" })).toBeVisible();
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
    await page.getByRole("button", { name: /^Mia/ }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await says(page, "You are still signed in");
  });
});

describe("the overview", () => {
  const lost = (days = 5) => {
    mia(null, { admin: true });
    members(({ role }) => role !== "maintainer");
    const gone = happened("Mia", "member_removed", "Max", { at: ago(days) });
    vi.mocked(api.getOverview).mockResolvedValue({
      ...{ people: 1, waiting: [], weeks: world.weeks },
      teams: [{ ...summary(world.team), lost_maintainer: gone }],
    });
  };

  type Situation = [string, title: string, text: string, link: string | null, () => void];
  test.each<Situation>([
    [
      "0 things need you",
      "Nothing needs you",
      "Payments has a maintainer.",
      "See all activity",
      () => {},
    ],
    [
      "1 thing needs you",
      "Payments has no maintainer",
      "You removed Max 5 days ago.",
      "Choose a maintainer",
      lost,
    ],
    [
      "2 things need an admin",
      "2 teams have no maintainer",
      "who is in Payments and Ghosts.",
      "Go to Payments", // Mia is no admin here, so this is all she can do about it
      () => {
        members(({ role }) => role !== "maintainer");
        world.others = [{ ...summary(world.team), slug: "ghosts", name: "Ghosts" }];
      },
    ],
    [
      "1 thing needs an admin",
      "The sign-in service is silent",
      "Nobody else gets in",
      null,
      () => {
        const half = { version: "1", environment: "test", running_since: ago(3), database_ms: 2 };
        vi.mocked(api.getServices).mockResolvedValue({ ...half, sign_in_ms: null });
      },
    ],
    [
      "? things need an admin", // whoever cannot ask cannot count
      "Dockyard does not answer",
      "may be out of date",
      null,
      () => vi.mocked(api.getServices).mockRejectedValue(refuse(0)),
    ],
    ["", "You are not in a team yet", "to add mia@example.com.", null, noTeams],
  ])("begins with the one number that matters: %s, %s", async (number, title, ...rest) => {
    const [text, link, prepare] = rest;
    prepare();
    const page = await open("/");
    await expect.element(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    expect(bigNumber() ?? "").toBe(number);
    // Something needs somebody? Then the whole page stands in the light of the warning lamp.
    expect(lightOfThePage()).toBe(/^(0|$)/.test(number) ? "var(--moon)" : "var(--warn)");
    const words = page.getByRole("main");
    await expect.element(words).toMatchTextContent(text);
    if (link) await expect.element(words.getByRole("link", { name: link }).first()).toBeVisible();
  });

  test.each([
    [5, /You removed Max 5 days ago\./, /The last change was 5 days ago\./],
    [20, /You removed Max on \d+\s\w+/, /The last change was on \d+\s\w+/],
  ])("what happened %i days ago stands in a whole sentence", async (days, removed, last) => {
    world.latest = [happened("Ada", "team_created", undefined, { at: ago(days) })];
    const quiet = await open("/");
    await expect.element(quiet.getByRole("main")).toMatchTextContent(last);
    await quiet.unmount();
    lost(days);
    const alarmed = await open("/");
    await expect.element(alarmed.getByRole("main")).toMatchTextContent(removed);
  });

  test("an admin without any team is asked to create the first one", async () => {
    mia(null, { admin: true });
    noTeams();
    const page = await open("/");
    await expect
      .element(page.getByRole("heading", { name: "Create the first team" }))
      .toBeVisible();
    await page.getByRole("button", { name: "New team" }).last().click();
    await expect.element(page.getByRole("dialog", { name: "New team" })).toBeVisible();
  });

  test("teams from before there was a log do not leave an empty panel", async () => {
    world.latest = [];
    const page = await open("/");
    const latest = page.getByRole("region", { name: "Latest" });
    await expect.element(latest.getByText("No change is on record yet.")).toBeVisible();
  });

  test("the chart counts the changes, shows one kind at a time, and is also a table", async () => {
    const page = await open("/");
    const chart = page.getByRole("region", { name: "Changes to the teams" });
    const week = (words: string) =>
      expect.element(chart.getByText(`18 Dec to 24 Dec: ${words}`)).toBeInTheDocument();
    await week("3 changes. Payments 3");
    await expect
      .element(chart.getByText("30 Oct to 5 Nov: 1 change. Payments 1"))
      .toBeInTheDocument();
    const added = chart.getByRole("button", { name: /^People added 2 ?, 1 more than/ });
    await added.click();
    await expect.element(added).toHaveAttribute("aria-pressed", "true");
    await week("2 changes. Payments 2");
    await chart.getByRole("button", { name: "Show as a table" }).click();
    const cells = chart.getByRole("cell").elements();
    expect(cells.map((cell) => cell.textContent).join(" ")).toBe("1 0 0 0 0 0 0 2 3");
  });
});

describe("a new team", () => {
  const openForm = async () => {
    mia(null, { admin: true });
    const page = await open("/");
    await page.getByRole("main").getByRole("button", { name: "New team" }).click();
    const form = page.getByRole("dialog", { name: "New team" });
    const fields = ["Name", "Address", "First maintainer"].map((name) => form.getByLabelText(name));
    const [name, address, maintainer] = fields as [Locator, Locator, Locator];
    return { page, form, name, address, maintainer };
  };
  const create = (form: Locator) => form.getByRole("button", { name: "Create team" }).click();

  test("its address follows the name until it is edited, and the crane brings it", async () => {
    const { page, form, name, address, maintainer } = await openForm();
    const zug = { slug: "zug", name: "Züge", color: 2, my_role: null, created_at: ago(0) };
    vi.mocked(api.createTeam).mockImplementation(async () => {
      world.others = [summary({ ...world.team, ...zug })];
      return { ...zug, has_maintainer: true };
    });
    await name.fill("Züge & Gleise");
    await expect.element(address).toHaveValue("zuge-gleise");
    await address.fill("ZUG");
    await name.fill("Züge");
    await expect.element(address).toHaveValue("zug");
    await maintainer.fill(" Ina@Example.com ");
    // The first colour that no team has yet
    await expect.element(form.getByRole("radio", { name: "Red" })).toBeChecked();
    await form.getByRole("radio", { name: "Yellow" }).click();
    await create(form);
    await says(page, "Created Züge. Its maintainer is ina@example.com.");
    const sent = { slug: "zug", name: "Züge", maintainer: "ina@example.com", color: 2 };
    expect(api.createTeam).toHaveBeenCalledExactlyOnceWith(sent);
    await expect.element(form).not.toBeInTheDocument();
    await expect.poll(() => yard.setDown.mock.calls).toEqual([["zug"]]);
  });

  test("an address that is taken is explained at the field, and nothing typed is lost", async () => {
    const { form, name, address, maintainer } = await openForm();
    vi.mocked(api.createTeam).mockRejectedValue(refuse(409));
    await name.fill("Payments");
    await maintainer.fill("ina@example.com");
    await create(form);
    await expect.element(form.getByText("Another team already has this address.")).toBeVisible();
    await expect.element(address).toHaveFocus();
    await expect.element(address).toHaveValue("payments");
  });

  test("what cannot work is never sent", async () => {
    const { form, name, address, maintainer } = await openForm();
    await address.fill("-x");
    await maintainer.fill("ina");
    await create(form);
    for (const words of ["Give the team a name.", /Use 3 to 40 small letters/, /like nina@/]) {
      await expect.element(form.getByText(words)).toBeVisible();
    }
    await expect.element(name).toHaveFocus();
    expect(api.createTeam).not.toHaveBeenCalled();
  });

  test("a failure is explained inside the window, not behind it", async () => {
    const { form, name, maintainer } = await openForm();
    vi.mocked(api.createTeam).mockRejectedValue(refuse(0));
    await name.fill("Search");
    await maintainer.fill("ina@example.com");
    await create(form);
    await expect.element(form.getByRole("alert")).toMatchTextContent("Dockyard did not answer.");
    await expect.element(name).toHaveValue("Search");
  });
});

describe("the people of a team", () => {
  const add = async (page: Page, email: string) => {
    await page.getByLabelText("Email").fill(email);
    await page.getByRole("button", { name: "Add to Payments" }).click();
  };
  const without = (name: string) => members(({ display_name }) => display_name !== name);

  test.each(["viewer", "developer"] as const)(
    "a %s sees who can change the team, and no controls",
    async (role) => {
      mia(role);
      const page = await open("/teams/payments");
      await expect.element(page.getByText("To change who is in this team, ask Max.")).toBeVisible();
      expect(controls(page)).toEqual([]);
    },
  );

  test("a maintainer adds somebody, by default with the role that can do least", async () => {
    vi.mocked(api.setMember).mockResolvedValue(person("New", "viewer", false));
    const page = await open("/teams/payments");
    await add(page, " New@Example.com ");
    await says(page, "Added new@example.com to Payments as viewer.");
    const sent = { email: "new@example.com", role: "viewer" };
    expect(api.setMember).toHaveBeenCalledExactlyOnceWith("payments", sent);
    await expect.element(page.getByLabelText("Email")).toHaveValue(""); // ready for the next one
    await expect.element(page.getByLabelText("Email")).toHaveFocus();
  });

  test("somebody who has already gone on to something else is not pulled back", async () => {
    const { promise, finish } = later(() => person("New", "viewer"));
    vi.mocked(api.setMember).mockReturnValue(promise);
    const page = await open("/teams/payments");
    await add(page, "new@example.com");
    const elsewhere = page.getByRole("link", { name: "Activity" });
    (elsewhere.element() as HTMLElement).focus();
    finish();
    await says(page, "Added new@example.com");
    await expect.element(elsewhere).toHaveFocus();
  });

  test.each([
    ["DEV@example.com", "Dev is already in Payments."], // would silently change Dev's role
    ["dev", "Write an email address"],
    ["", "Write an email address"],
  ])("adding %j is stopped before it is sent", async (email, sentence) => {
    const page = await open("/teams/payments");
    await add(page, email);
    await expect.element(page.getByText(sentence, { exact: false })).toBeVisible();
    await expect.element(page.getByLabelText("Email")).toHaveFocus();
    expect(api.setMember).not.toHaveBeenCalled();
  });

  test("a second click while saving is ignored", async () => {
    const { promise, finish } = later(() => person("New", "viewer"));
    vi.mocked(api.setMember).mockReturnValue(promise);
    const page = await open("/teams/payments");
    await add(page, "new@example.com");
    await page.getByRole("button", { name: "Add to Payments" }).click({ force: true });
    expect(api.setMember).toHaveBeenCalledOnce();
    finish();
    await says(page, "Added new@example.com");
  });

  test.each([
    [0, "Dockyard did not answer."],
    [500, "Something failed inside Dockyard."],
  ])("when saving fails with %i, the typed address stays", async (status, sentence) => {
    vi.mocked(api.setMember).mockRejectedValue(refuse(status));
    const page = await open("/teams/payments");
    await add(page, "new@example.com");
    await says(page, sentence);
    await expect.element(page.getByLabelText("Email")).toHaveValue("new@example.com");
  });

  test("losing the maintainer role while the page is open removes the controls", async () => {
    vi.mocked(api.setMember).mockRejectedValue(refuse(403));
    const page = await open("/teams/payments");
    await expect.element(page.getByLabelText("Email")).toBeVisible();
    mia("viewer");
    await add(page, "new@example.com");
    await says(page, "Your role no longer allows this.");
    await expect.poll(() => controls(page)).toEqual([]);
  });

  test("a new role is shown at once, saved, and announced", async () => {
    const { promise, finish } = later(() => person("Dev", "viewer"));
    vi.mocked(api.setMember).mockReturnValue(promise);
    const page = await open("/teams/payments");
    await choose(page, "Role of Dev", "Viewer");
    const role = page.getByRole("combobox", { name: "Role of Dev" });
    await expect.element(role).toMatchTextContent("Viewer");
    without("Dev");
    world.team.members.push(person("Dev", "viewer"));
    finish();
    await says(page, "Dev is now viewer in Payments.");
    const sent = { email: "dev@example.com", role: "viewer" };
    expect(api.setMember).toHaveBeenCalledExactlyOnceWith("payments", sent);
    await expect.element(role).toMatchTextContent("Viewer");
  });

  test("a role that could not be saved goes back to what it was", async () => {
    vi.mocked(api.setMember).mockRejectedValue(refuse(500));
    const page = await open("/teams/payments");
    await choose(page, "Role of Dev", "Maintainer");
    await says(page, "Something failed inside Dockyard.");
    await expect
      .element(page.getByRole("combobox", { name: "Role of Dev" }))
      .toMatchTextContent("Developer");
  });

  test("giving up control oneself is asked first, and nothing happens without a yes", async () => {
    const page = await open("/teams/payments");
    await choose(page, "Role of Mia", "Viewer");
    const question = page.getByRole("alertdialog", { name: "Become viewer in Payments?" });
    await expect.element(question).toMatchTextContent("you cannot undo this yourself");
    await question.getByRole("button", { name: "Stay maintainer" }).click();
    await expect.element(question).not.toBeInTheDocument();
    await expect
      .element(page.getByRole("combobox", { name: "Role of Mia" }))
      .toMatchTextContent("Maintainer");
    expect(api.setMember).not.toHaveBeenCalled();
  });

  test("lowering the last maintainer is warned about, lowering one of two is not", async () => {
    vi.mocked(api.setMember).mockResolvedValue(person("Max", "viewer"));
    const page = await open("/teams/payments"); // Mia and Max
    await choose(page, "Role of Max", "Viewer");
    await says(page, "Max is now viewer in Payments.");
    await page.unmount();

    mia(null, { admin: true }); // now only Max
    const again = await open("/teams/payments");
    await choose(again, "Role of Max", "Viewer");
    const question = again.getByRole("alertdialog", { name: "Make Max viewer?" });
    await expect.element(question).toMatchTextContent("Nobody will be left");
  });

  test("removing asks first, starting on the harmless answer", async () => {
    vi.mocked(api.removeMember).mockImplementation(async () => {
      without("Dev");
      return undefined as never;
    });
    const page = await open("/teams/payments");
    await page.getByRole("button", { name: "Remove Dev" }).click();
    const question = page.getByRole("alertdialog", { name: "Remove Dev from Payments?" });
    await expect.element(question.getByRole("button", { name: "Keep Dev" })).toHaveFocus();
    expect(api.removeMember).not.toHaveBeenCalled();
    await question.getByRole("button", { name: "Remove Dev" }).click();
    await says(page, "Removed Dev from Payments.");
    expect(api.removeMember).toHaveBeenCalledExactlyOnceWith("payments", "id-of-Dev");
    await expect.element(page.getByText("dev@example.com")).not.toBeInTheDocument();
    // The button that opened the question is gone, so the focus goes to the top of the list.
    await expect.element(page.getByRole("heading", { name: "People" })).toHaveFocus();
  });

  test("who changes their mind goes on where they were", async () => {
    const page = await open("/teams/payments");
    const [question, remove] = [
      page.getByRole("alertdialog"),
      page.getByRole("button", { name: "Remove Dev" }),
    ];
    for (const changeMyMind of [
      () => userEvent.keyboard("{Escape}"),
      () => question.getByRole("button", { name: "Keep Dev" }).click(),
    ]) {
      await remove.click();
      await expect.element(question).toBeVisible();
      await changeMyMind();
      await expect.element(question).not.toBeInTheDocument();
      await expect.element(remove).toHaveFocus();
    }

    await choose(page, "Role of Mia", "Viewer");
    await question.getByRole("button", { name: "Stay maintainer" }).click();
    await expect.element(question).not.toBeInTheDocument();
    await expect.element(page.getByRole("combobox", { name: "Role of Mia" })).toHaveFocus();
  });

  test("somebody else was faster: the page says so and catches up", async () => {
    vi.mocked(api.removeMember).mockRejectedValue(refuse(404));
    const page = await open("/teams/payments");
    await page.getByRole("button", { name: "Remove Dev" }).click();
    without("Dev");
    await page.getByRole("alertdialog").getByRole("button", { name: "Remove Dev" }).click();
    await says(page, "Dev was already removed from Payments.");
    await expect.element(page.getByText("dev@example.com")).not.toBeInTheDocument();
  });

  test("leaving a team oneself is warned about and leads to the overview", async () => {
    vi.mocked(api.removeMember).mockImplementation(async () => {
      vi.mocked(api.getTeam).mockRejectedValue(refuse(404)); // the team is now out of sight
      noTeams();
      return undefined as never;
    });
    const page = await open("/teams/payments");
    await page.getByRole("button", { name: "Leave Payments" }).click();
    const question = page.getByRole("alertdialog", { name: "Leave Payments?" });
    await expect.element(question).toMatchTextContent("You lose access at once.");
    await question.getByRole("button", { name: "Leave Payments" }).click();
    await says(page, "You left Payments.");
    await expect.element(page.getByText("You are not in a team yet")).toBeVisible();
  });
});

describe("the activity", () => {
  test("its filters are part of the address, and only known ones count", async () => {
    const page = await open("/activity?team=payments&kind=added");
    const wanted = { team: "payments", action: "member_added", limit: 21 };
    await expect.poll(() => vi.mocked(api.getChanges).mock.lastCall?.[0]).toEqual(wanted);
    await choose(page, "Kind of change", "People removed");
    await expect
      .poll(() => vi.mocked(api.getChanges).mock.lastCall?.[0])
      .toEqual({ ...wanted, action: "member_removed" });
    await page.unmount();
    await open("/activity?kind=constructor");
    await expect.poll(() => vi.mocked(api.getChanges).mock.lastCall?.[0]).toEqual({ limit: 21 });
  });

  test("older changes follow after the last one, until there are no more", async () => {
    const lines = Array.from({ length: 23 }, (_, i) => happened("Ada", "member_added", `P${i}`));
    vi.mocked(api.getChanges).mockImplementation(async ({ before = Infinity, limit = 0 }) =>
      lines.filter(({ id }) => id < (before ?? Infinity)).slice(0, limit),
    );
    const page = await open("/activity");
    const shown = page.getByRole("main").getByRole("listitem");
    await expect.element(shown.first()).toMatchTextContent("Ada added P0 to Payments");
    expect(shown.elements()).toHaveLength(20);
    const older = page.getByRole("button", { name: "Show older changes" });
    await older.click();
    await expect.element(shown.last()).toMatchTextContent("Ada added P22 to Payments");
    expect(shown.elements()).toHaveLength(23);
    expect(older.elements()).toEqual([]);
  });
});

describe("the frame around the pages", () => {
  test("the search opens with the keyboard, finds a team and goes there", async () => {
    world.others = [{ ...summary(world.team), slug: "search", name: "Search" }];
    const page = await open("/");
    await expect.element(page.getByRole("heading", { level: 1 })).toBeVisible();
    await userEvent.keyboard("{Control>}k{/Control}");
    const field = page.getByRole("combobox");
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard("nobody");
    await expect.element(page.getByText("Nothing is called “nobody”.")).toBeVisible();
    await field.fill("Pay"); // Ctrl+A would select everything, but not on a Mac
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("heading", { name: "Payments" })).toBeVisible();
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    await expect.element(page.getByRole("main")).toHaveFocus();
  });

  test("a window that the search opens gets the focus and keeps it", async () => {
    mia(null, { admin: true });
    const page = await open("/");
    await page.getByRole("button", { name: "Search" }).click();
    await expect.element(page.getByRole("combobox")).toHaveFocus();
    await userEvent.keyboard("new{Enter}");
    const name = page.getByRole("dialog", { name: "New team" }).getByLabelText("Name");
    await expect.element(name).toHaveFocus();
    await expect.element(page.getByRole("combobox")).not.toBeInTheDocument();
    await expect.element(name).toHaveFocus();
  });

  test("closing the search returns to where one was", async () => {
    const page = await open("/");
    const button = page.getByRole("button", { name: "Search" });
    await button.click();
    await expect.element(page.getByRole("combobox")).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    await expect.element(button).toHaveFocus();
  });

  test("the choice between night and day is kept", async () => {
    const page = await open("/");
    await page.getByRole("button", { name: "Switch to daylight" }).click();
    await expect.element(page.getByRole("button", { name: "Switch to night" })).toBeVisible();
    expect(document.documentElement).toHaveClass("day");
    expect(Object.values(localStorage)).toEqual(["day"]);
  });

  test("on a phone the menu closes as soon as it has led somewhere", async () => {
    await browser.viewport(390, 800);
    try {
      const page = await open("/");
      await page.getByRole("button", { name: "Menu" }).click();
      const menu = page.getByRole("dialog", { name: "Menu" });
      await menu.getByRole("link", { name: "Payments" }).click();
      await expect.element(page.getByRole("heading", { name: "Payments" })).toBeVisible();
      await expect.element(menu).not.toBeInTheDocument();
    } finally {
      await browser.viewport(1280, 800);
    }
  });
});

describe("the yard behind the pages", () => {
  const theWords = () => document.querySelector(".say")?.getBoundingClientRect() as DOMRect;
  /** How far the yard has to be quiet, and how far it is. */
  const edges = ({ right, top, bottom }: DOMRect) =>
    [right, top, bottom].map((edge) => `${Math.round(edge)}px`);
  const reach = () => {
    const yard = document.querySelector<HTMLElement>(":is(.app, .gate) > .yard")?.style;
    const names = ["--words", "--words-top", "--words-bottom"];
    return names.map((name) => yard?.getPropertyValue(name));
  };

  /** The part of the picture into which the camera puts the containers, in pixels of the window. */
  function free() {
    const [box, first] = yard.enter.mock.lastCall as [HTMLElement, View];
    const { margins: m } = (yard.show.mock.lastCall?.[0] as View | undefined) ?? first;
    const { left, top, right, bottom } = box.getBoundingClientRect();
    if (!m) throw new Error("the camera does not know where the words are");
    return {
      left: left + m.left,
      top: top + m.top,
      right: right - m.right,
      bottom: bottom - m.bottom,
    };
  }

  // Page and camera have to agree about when a window is narrow. Some readers need more space between
  // letters, words and lines (WCAG 1.4.12), and every text gets longer.
  const roomy = document.createElement("style");
  roomy.textContent =
    "* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; line-height: 1.5 !important }";
  test.each([
    [320, 640, "normal"],
    [320, 640, "roomy"],
    [390, 800, "normal"],
    [900, 700, "normal"],
    [900, 700, "roomy"],
    [1151, 700, "normal"],
    [1152, 700, "normal"],
    [1152, 700, "roomy"],
    [1536, 730, "normal"],
    [2560, 1300, "normal"],
  ])("at %i by %i pixels no container stands behind %s words", async (width, height, words) => {
    await browser.viewport(width, height);
    if (words === "roomy") document.head.append(roomy);
    try {
      for (const address of ["/", "/activity", "/teams/payments", "/sign-in"]) {
        vi.clearAllMocks();
        if (address === "/sign-in") vi.mocked(api.getMe).mockRejectedValue(refuse(401));
        const page = await open(address);
        await expect.element(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect.poll(() => yard.enter.mock.calls).not.toEqual([]);
        await document.fonts.ready;
        expect(bigNumber() !== undefined).toBe(address !== "/sign-in");
        await expect.poll(reach).toEqual(edges(theWords()));
        await expect
          .poll(() => {
            const words = theWords();
            const { left, top, right, bottom } = free();
            const beside = left >= words.right || right <= words.left;
            const aboveOrBelow = top >= words.bottom || bottom <= words.top;
            const [wide, high] = [Math.round(right - left), Math.round(bottom - top)];
            if (!beside && !aboveOrBelow) return `${address}: behind the words`;
            return wide > 200 && high > 100 ? "fine" : `${address}: only ${wide} by ${high} pixels`;
          })
          .toBe("fine");
        await page.unmount();
      }
    } finally {
      roomy.remove();
      await browser.viewport(1280, 800);
    }
  });

  test("a page stands in its team's colour, and in amber while nobody is in charge", async () => {
    const page = await open("/teams/payments");
    await expect.element(page.getByRole("heading", { name: "Payments" })).toBeVisible();
    expect(lightOfThePage()).toBe(paint(world.team.color));
    await page.unmount();
    members(({ role }) => role !== "maintainer");
    const again = await open("/teams/payments");
    await expect.element(again.getByRole("heading", { name: "Payments" })).toBeVisible();
    expect(bigNumber()).toBe("0 maintainers");
    expect(lightOfThePage()).toBe("var(--warn)");
  });

  test("when the graphics chip takes the yard back, a still picture takes its place", async () => {
    const still = () => document.querySelector(".yard-still");
    const { promise, finish } = later(() => {});
    yard.lost = promise;
    const page = await open("/");
    await expect.poll(() => yard.enter.mock.calls).toHaveLength(1);
    expect(still()).toBeNull();
    finish();
    await expect.poll(still).not.toBeNull();
    // The picture is as quiet behind the words as the yard was, also when they move.
    await browser.viewport(700, 800);
    await expect.poll(reach).toEqual(edges(theWords()));
    await browser.viewport(1280, 800);
    await expect.poll(reach).toEqual(edges(theWords()));
    yard.lost = new Promise<void>(() => {}); // the next page may try again
    await page.getByRole("link", { name: "Activity", exact: true }).click();
    await expect.poll(() => yard.enter.mock.calls).toHaveLength(2);
    expect(still()).toBeNull();
  });
});

describe("problems", () => {
  test("a team that does not exist and a team of others look exactly the same", async () => {
    vi.mocked(api.getTeam).mockRejectedValue(refuse(404));
    const page = await open("/teams/secret-project");
    await expect.element(page.getByRole("heading", { name: "No such team" })).toBeVisible();
    expect(document.body.textContent).not.toContain("secret-project");
    // The rest of Dockyard stays within reach.
    await expect.element(page.getByRole("link", { name: "Payments" })).toBeVisible();
  });

  test("when Dockyard is down, the page offers to try again", async () => {
    vi.mocked(api.getMe).mockRejectedValue(refuse(0));
    const page = await open("/");
    await expect
      .element(page.getByRole("heading", { name: "Dockyard does not answer" }))
      .toBeVisible();
    await expect.element(page.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  test("an address that leads nowhere says so", async () => {
    const page = await open("/nowhere");
    await expect.element(page.getByRole("heading", { name: "Nothing here" })).toBeVisible();
  });
});
