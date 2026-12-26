import { expect } from "@playwright/test";
import { newTeam, test } from "./people";

test("the first day of a team, from its creation to somebody leaving", async ({ visit }) => {
  const [carol, bob, dave] = await Promise.all([visit("carol"), visit("bob"), visit("dave")]);
  const slug = `ship-${crypto.randomUUID()}`.slice(0, 20);
  const name = `Ship ${slug.slice(5, 9)}`; // only this run has it, also when a run is repeated

  await carol.locator(".bar").getByRole("button", { name: "New team" }).click();
  await carol.getByLabel("Name", { exact: true }).fill(name);
  await carol.getByLabel("Address").fill(slug);
  await carol.getByLabel("First maintainer").fill("bob@example.com");
  await carol.getByRole("button", { name: "Create team" }).click();
  await expect(carol.getByRole("status")).toContainText(
    `Created ${name}. Its maintainer is bob@example.com.`,
  );
  const link = carol.getByRole("navigation").getByRole("link", { name });
  await expect(link).toHaveAttribute("href", `/teams/${slug}`);

  await bob.goto(`/teams/${slug}`);
  await bob.getByLabel("Email").fill("dave@example.com");
  await bob.getByRole("button", { name: `Add to ${name}` }).click();
  await expect(bob.getByRole("status")).toContainText(`Added dave@example.com to ${name}`);
  await bob.getByRole("combobox", { name: "Role of Dave" }).click();
  await bob.getByRole("option", { name: "Developer" }).click();
  await expect(bob.getByRole("status")).toContainText(`Dave is now developer in ${name}.`);

  await dave.reload();
  await dave.getByRole("navigation").getByRole("link", { name }).click();
  await expect(dave.getByText("To change who is in this team, ask Bob.")).toBeVisible();
  await expect(dave.getByRole("main").getByRole("combobox")).toHaveCount(0);
  await expect(dave.getByRole("button", { name: /Add|Remove|Leave/ })).toHaveCount(0);

  await bob.getByRole("button", { name: "Remove Dave" }).click();
  await bob.getByRole("alertdialog").getByRole("button", { name: "Remove Dave" }).click();
  await expect(bob.getByRole("status")).toContainText(`Removed Dave from ${name}.`);
  await dave.reload();
  await expect(dave.getByRole("heading", { name: "No such team" })).toBeVisible();

  // Nobody typed this in: the API writes it down together with every change.
  const log = bob.getByRole("region", { name: "What happened here" }).getByRole("listitem");
  await expect(log).toHaveText([
    /You removed Dave/,
    /You made Dave developer/,
    /You added Dave as viewer/,
    /Carol added you as maintainer/,
    /Carol created the team/,
  ]);
});

test("hiding a button is not security: the API refuses as well", async ({ visit }) => {
  const dave = await visit("dave");
  // Dave opens the browser's developer tools and sends what the page does not offer.
  const attempt = (team: string) =>
    dave.evaluate(async (slug) => {
      const answer = await fetch(`/api/teams/${slug}/members`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "dave@example.com", role: "maintainer" }),
      });
      return answer.status;
    }, team);
  expect(await attempt("search")).toBe(403); // a viewer there
  const carol = await visit("carol");
  const elsewhere = await newTeam(carol, "Secret");
  expect(await attempt(elsewhere.replace("/teams/", ""))).toBe(404); // not even told it exists
});

test("a hostile team name is only ever text", async ({ visit }) => {
  const carol = await visit("carol");
  const name = `<img src=x onerror="document.title='hacked'">`;
  await carol.goto(await newTeam(carol, name));
  await expect(carol.getByRole("heading", { name })).toBeVisible();
  await expect(carol).toHaveTitle(`${name} | Dockyard`);
  await expect(carol.locator("img")).toHaveCount(0);
});

test("the browser itself refuses text that tries to become code", async ({ page }) => {
  // Not opened with visit(), which would report the refusal below as a problem.
  await page.goto("/sign-in");
  const trick = page.evaluate(() => {
    document.body.innerHTML = "<b>text from an attacker</b>";
  });
  await expect(trick).rejects.toThrow("TrustedHTML");
});
