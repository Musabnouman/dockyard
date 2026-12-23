import { expect } from "@playwright/test";
import { signIn, test } from "./people";

for (const [name, payments, search] of [
  ["alice", "Developer", null],
  ["bob", null, "Maintainer"],
  ["carol", "Not a member", "Not a member"], // a platform admin sees every team
  ["dave", "Developer", "Viewer"],
]) {
  test(`${name} signs in and sees the right teams with the right role`, async ({ visit }) => {
    const page = await visit(name as string);
    // Other tests add these people to teams of their own, so look at these two teams only.
    const row = (team: string) => page.getByRole("listitem").filter({ hasText: team });
    await expect(row("Payments")).toHaveText(payments ? [`Payments${payments}`] : []);
    await expect(row("Search")).toHaveText(search ? [`Search${search}`] : []);
  });
}

test("eve has an account but no invitation, so Dockyard refuses her", async ({ visit }) => {
  const page = await visit();
  await signIn(page, "eve");
  await expect(page.getByRole("alert")).toContainText("no invitation to Dockyard");
  expect((await page.request.get("/api/me")).status()).toBe(401);
});

test("a wrong password never gets past the sign-in provider", async ({ visit }) => {
  const page = await visit();
  await signIn(page, "alice", "wrong");
  await expect(page.locator("input[name=password]")).toBeVisible();
  expect(new URL(page.url()).port).toBe("8080");
  expect((await page.request.get("/api/me")).status()).toBe(401);
});

test("a link to a team survives signing in", async ({ visit }) => {
  const page = await visit();
  await page.goto("/teams/search");
  await expect(page).toHaveURL("/sign-in");
  await signIn(page, "bob");
  await expect(page.getByRole("heading", { name: "Search" })).toBeVisible();
  await expect(page).toHaveURL("/teams/search");
});

test("after signing out, Back shows nothing", async ({ visit }) => {
  const page = await visit("bob");
  await page.getByRole("link", { name: "Search" }).click();
  await expect(page.getByText("dave@example.com")).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/sign-in");
  await page.goBack();
  await expect(page).toHaveURL("/sign-in");
  await expect(page.getByText("dave@example.com")).toBeHidden();
  expect((await page.request.get("/api/me")).status()).toBe(401);
});
