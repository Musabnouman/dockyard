import { test as base, expect, type Page } from "@playwright/test";

/** Fill in the form of the sign-in provider (Dex), which is not one of our pages. */
export async function signIn(page: Page, name: string, password = "dockyard-demo") {
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.locator("input[name=login]").fill(`${name}@example.com`);
  await page.locator("input[name=password]").fill(password);
  await page.locator("button[type=submit]").click();
}

type Visit = (name?: string) => Promise<Page>;

export const test = base.extend<{ visit: Visit }>({
  /**
   * Opens a separate browser for somebody and signs them in; without a name, for a stranger.
   * Whatever a test does, no page may crash or try something that the content rules forbid.
   */
  visit: async ({ browser }, use) => {
    const problems: string[] = [];
    const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = [];
    await use(async (name) => {
      const context = await browser.newContext();
      contexts.push(context);
      context.on("weberror", (crash) => problems.push(crash.error().message));
      context.on("console", (message) => {
        if (message.text().includes("Content Security Policy")) problems.push(message.text());
      });
      const page = await context.newPage();
      await page.goto("/sign-in");
      if (name) {
        await signIn(page, name);
        await expect(page.getByRole("heading", { name: "Teams" })).toBeVisible();
      }
      return page;
    });
    await Promise.all(contexts.map((context) => context.close()));
    expect(problems).toEqual([]);
  },
});

/** A team only one test knows, because the tests share a database and run side by side. */
export async function newTeam(admin: Page, name: string, members: Record<string, string> = {}) {
  const slug = `t-${crypto.randomUUID()}`.slice(0, 20);
  expect((await admin.request.post("/api/teams", { data: { slug, name } })).status()).toBe(201);
  for (const [person, role] of Object.entries(members)) {
    const data = { email: `${person}@example.com`, role };
    expect((await admin.request.put(`/api/teams/${slug}/members`, { data })).status()).toBe(200);
  }
  return `/teams/${slug}`;
}
