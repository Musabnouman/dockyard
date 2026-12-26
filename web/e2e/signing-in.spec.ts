import { expect } from "@playwright/test";
import { signIn, test } from "./people";

for (const [name, ...teams] of [
  ["alice", "Mobile Viewer", "Payments Developer"],
  ["bob", "Checkout Viewer", "Platform Developer", "Search Maintainer"],
  // A platform admin sees every team without being in one.
  ["carol", "Checkout", "Data", "Mobile", "Payments", "Platform", "Search"],
  ["dave", "Mobile Viewer", "Payments Developer", "Search Viewer"],
] as const) {
  test(`${name} signs in and sees the right teams with the right role`, async ({ visit }) => {
    const page = await visit(name);
    await page.getByRole("button", { name: "Search", exact: true }).click();
    // Other tests add these people to teams of their own, so look at the teams of the demo only.
    const found = page.getByRole("option", {
      name: /^(Checkout|Data|Mobile|Payments|Platform|Search)/,
    });
    await expect(found).toHaveText([...teams], { useInnerText: true });
  });
}

test("eve has an account but is in no team, so Dockyard refuses her", async ({ visit }) => {
  const page = await visit();
  await signIn(page, "eve");
  await expect(page.getByRole("alert")).toContainText("nobody has added it to a team");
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
  await page.getByRole("navigation").getByRole("link", { name: "Search" }).click();
  await expect(page.getByText("dave@example.com")).toBeVisible();
  await page.getByRole("button", { name: /^Bob/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/sign-in");
  await page.goBack();
  await expect(page).toHaveURL("/sign-in");
  await expect(page.getByText("dave@example.com")).toBeHidden();
  expect((await page.request.get("/api/me")).status()).toBe(401);
});
