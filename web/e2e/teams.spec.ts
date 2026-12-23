import { expect } from "@playwright/test";
import { newTeam, test } from "./people";

test("the first day of a team, from its creation to somebody leaving", async ({ visit }) => {
  const [carol, bob, dave] = await Promise.all([visit("carol"), visit("bob"), visit("dave")]);
  const address = `ship-${crypto.randomUUID()}`.slice(0, 20);

  await carol.getByLabel("Name").fill("Shipping");
  await carol.getByLabel("Address").fill(address);
  await carol.getByRole("button", { name: "Create team" }).click();
  await expect(carol).toHaveURL(`/teams/${address}`);
  await carol.getByLabel("Email").fill("bob@example.com");
  await carol.getByRole("radio", { name: "Maintainer" }).check();
  await carol.getByRole("button", { name: "Add to Shipping" }).click();
  await expect(carol.getByRole("status")).toContainText("Added bob@example.com to Shipping");

  await bob.goto(`/teams/${address}`);
  await bob.getByLabel("Email").fill("dave@example.com");
  await bob.getByRole("button", { name: "Add to Shipping" }).click();
  await bob.getByRole("button", { name: "Change Dave" }).click();
  const members = bob.getByRole("list", { name: "Members" });
  await members.getByRole("radio", { name: "Developer" }).check();
  await members.getByRole("button", { name: "Save role" }).click();
  await expect(bob.getByRole("status")).toContainText("Dave is now a developer in Shipping.");

  await dave.reload();
  await dave.getByRole("link", { name: "Shipping" }).click();
  await expect(dave.getByText("You are a developer here.")).toBeVisible();
  await expect(dave.getByText("To change who is in this team, ask Bob.")).toBeVisible();
  await expect(dave.getByRole("button", { name: /Change|Add/ })).toHaveCount(0);

  await bob.getByRole("button", { name: "Change Dave" }).click();
  await members.getByRole("button", { name: "Remove from team" }).click();
  await members.getByRole("button", { name: "Remove Dave" }).click();
  await expect(bob.getByRole("status")).toContainText("Removed Dave from Shipping.");
  await dave.reload();
  await expect(dave.getByRole("heading", { name: "No such team" })).toBeVisible();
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
