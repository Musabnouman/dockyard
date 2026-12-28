import { test as base, expect, type Page } from "@playwright/test";

/** Fill in the form of the sign-in provider (Dex), which is not one of our pages. */
export async function signIn(page: Page, name: string, password = "dockyard-demo") {
  await page.getByRole("link", { name: "Continue" }).click();
  await page.locator("input[name=login]").fill(`${name}@example.com`);
  await page.locator("input[name=password]").fill(password);
  await page.locator("button[type=submit]").click();
}

type Wishes = {
  theme?: "night" | "day";
  calm?: boolean;
  /** A computer that cannot draw in 3D. */
  flat?: boolean;
  /** Draw in 3D even if only the processor can do it, as on GitHub's computers. */
  live?: boolean;
};
type Visit = (name?: string, wishes?: Wishes) => Promise<Page>;

function without3D() {
  const canvas = HTMLCanvasElement.prototype;
  const get = canvas.getContext as (...wish: unknown[]) => unknown;
  canvas.getContext = function (this: HTMLCanvasElement, kind: string, ...wishes: unknown[]) {
    return kind.startsWith("webgl") ? null : get.call(this, kind, ...wishes);
  } as typeof canvas.getContext;
}

function pretendAChip() {
  const gl = WebGL2RenderingContext.prototype;
  const ask = gl.getParameter;
  const UNMASKED_RENDERER_WEBGL = 0x9246;
  gl.getParameter = function (what) {
    return what === UNMASKED_RENDERER_WEBGL ? "a graphics chip" : ask.call(this, what);
  };
}

export const test = base.extend<{ visit: Visit }>({
  /**
   * Opens a separate browser for somebody and signs them in; without a name, for a stranger.
   * Whatever a test does, no page may crash or try something that the content rules forbid.
   */
  visit: async ({ browser, baseURL }, use) => {
    const problems: string[] = [];
    const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = [];
    await use(async (name, { theme = "night", calm, flat, live } = {}) => {
      const chosen = [{ name: "dockyard:theme", value: theme }];
      const context = await browser.newContext({
        reducedMotion: calm ? "reduce" : null,
        storageState: { cookies: [], origins: [{ origin: baseURL ?? "", localStorage: chosen }] },
      });
      contexts.push(context);
      if (flat) await context.addInitScript(without3D);
      if (live) await context.addInitScript(pretendAChip);
      context.on("weberror", (crash) => problems.push(crash.error().message));
      context.on("console", (message) => {
        if (message.text().includes("Content Security Policy")) problems.push(message.text());
      });
      const page = await context.newPage();
      await page.goto("/sign-in");
      if (name) {
        await signIn(page, name);
        await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
      }
      return page;
    });
    await Promise.all(contexts.map((context) => context.close()));
    expect(problems).toEqual([]);
  },
});

/** A team only one test knows, because the tests share a database. Lea is its first maintainer. */
export async function newTeam(admin: Page, name: string, others: Record<string, string> = {}) {
  const slug = `t-${crypto.randomUUID()}`.slice(0, 20);
  const data = { slug, name, maintainer: "lea@example.com" };
  expect((await admin.request.post("/api/teams", { data })).status()).toBe(201);
  for (const [person, role] of Object.entries(others)) {
    const data = { email: person.includes("@") ? person : `${person}@example.com`, role };
    expect((await admin.request.put(`/api/teams/${slug}/members`, { data })).status()).toBe(200);
  }
  return `/teams/${slug}`;
}

/** Everything that was on its way in or out has arrived. */
export const settled = (page: Page) =>
  page.waitForFunction(() =>
    document
      .getAnimations()
      .every(({ playState, effect }) =>
        playState === "running" ? effect?.getComputedTiming().endTime === Infinity : true,
      ),
  );
