/** Things that must hold for every person, every screen and every browser. */

import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";
import { hardToRead } from "./contrast";
import { newTeam, settled, test } from "./people";

async function expectAccessible(page: Page) {
  // On a busy computer the address is there before the page is.
  await expect(page.locator("main h1")).toBeVisible();
  await settled(page); // half faded in, no text has its full contrast
  const axe = new AxeBuilder({ page });
  // They catch the focus where a window ends, and hand it on at once.
  axe.exclude("[data-base-ui-focus-guard]");
  // Everything has to be in a named part of the page. Only an open menu belongs to its button,
  // wherever it stands in the document.
  if ((await page.getByRole("menu").or(page.getByRole("listbox")).count()) > 0) {
    axe.disableRules("region");
  }
  const { violations } = await axe.analyze();
  expect(violations.flatMap(({ id, nodes }) => nodes.map(({ html }) => `${id}: ${html}`))).toEqual(
    [],
  );
}

for (const theme of ["night", "day"] as const) {
  test(`every page and window is accessible at ${theme}`, async ({ visit }) => {
    test.slow(); // sixteen inspections
    const stranger = await visit(undefined, { theme, calm: true });
    await stranger.goto("/sign-in?problem=expired");
    await expect(stranger.getByRole("alert")).toContainText("took too long");
    await expectAccessible(stranger);

    const carol = await visit("carol", { theme, calm: true });
    await expect(carol.getByRole("heading", { name: "Services" })).toBeVisible();
    await expectAccessible(carol);
    await carol.getByRole("button", { name: "Show as a table" }).click();
    await expect(carol.getByRole("columnheader").first()).toBeVisible();
    await expectAccessible(carol);
    await carol.keyboard.press("Control+k");
    await expect(carol.getByRole("combobox", { name: "Go to a team" })).toBeFocused();
    await expectAccessible(carol);
    await carol.keyboard.press("Escape");
    await carol.getByRole("button", { name: /^Carol/ }).click();
    await expect(carol.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
    await expectAccessible(carol);
    await carol.keyboard.press("Escape");
    await carol.locator(".bar").getByRole("button", { name: "New team" }).click();
    await carol.getByRole("button", { name: "Create team" }).click();
    await expect(carol.getByText("Give the team a name.")).toBeVisible();
    await expectAccessible(carol);

    await carol.goto(await newTeam(carol, "Ada", { max: "viewer" }));
    await expectAccessible(carol);
    await carol.getByRole("combobox", { name: "Role of max" }).click();
    await expect(carol.getByRole("listbox")).toBeVisible();
    await expectAccessible(carol);
    await carol.getByRole("option", { name: "Developer" }).click();
    await expect(carol.getByRole("status")).toContainText("max is now developer in Ada.");
    await expectAccessible(carol);
    await carol.getByRole("button", { name: "Remove lea" }).click();
    await expect(carol.getByRole("alertdialog")).toContainText("Nobody will be left");
    await expectAccessible(carol);

    await carol.goto("/activity");
    await expectAccessible(carol);
    await carol.goto("/teams/no-such-team");
    await expect(carol.getByRole("heading", { name: "No such team" })).toBeVisible();
    await expectAccessible(carol);

    await carol.setViewportSize({ width: 390, height: 800 });
    await carol.goto("/");
    await expectAccessible(carol);
    await carol.getByRole("button", { name: "Menu" }).click();
    await expect(carol.getByRole("dialog", { name: "Menu" })).toBeVisible();
    await expectAccessible(carol);
  });
}

const SIZES = [
  { width: 1536, height: 730 },
  { width: 1152, height: 700 }, // the narrowest one with the yard next to the words
  { width: 390, height: 800 },
];

/** Scrolls down step by step. Says whether this is the end of the page. */
const scrollTo = (page: Page, y: number) =>
  page.evaluate((y) => {
    const main = document.querySelector("main") as HTMLElement;
    const page = document.scrollingElement as HTMLElement;
    const scroller = main.scrollHeight > main.clientHeight + 1 ? main : page;
    scroller.scrollTop = y;
    return scroller.scrollTop + scroller.clientHeight + 1 >= scroller.scrollHeight;
  }, y);

for (const theme of ["night", "day"] as const) {
  for (const flat of [false, true]) {
    const where = flat ? "in front of the still picture" : "wherever the yard stands behind it";
    test(`every word can be read at ${theme}, ${where}`, async ({ visit }) => {
      test.slow(); // up to sixty pictures
      const wishes = { theme, flat, live: !flat, calm: true };
      const [stranger, carol] = [await visit(undefined, wishes), await visit("carol", wishes)];
      // Without a maintainer: the lamp on its container is the brightest thing in the yard.
      const lonely = await newTeam(carol, "Lonely", { max: "viewer" });
      const { members } = await (await carol.request.get(`/api${lonely}`)).json();
      const [lea] = members.filter(({ role }: { role: string }) => role === "maintainer");
      const gone = await carol.request.delete(`/api${lonely}/members/${lea.user_id}`);
      expect(gone.ok()).toBe(true);

      let seen = 0;
      const weak: string[] = [];
      const look = async (page: Page, where: string) => {
        const found = await hardToRead(page);
        seen += found.seen;
        weak.push(...found.weak.map((words) => `${where}: ${words}`));
      };
      const readAll = async (page: Page, address: string, width: number) => {
        await page.goto(address);
        await expect(page.locator("main h1")).toBeVisible();
        const yard = page.locator(".yard-host[data-live], .yard-still").first();
        await expect(yard).toBeVisible({ timeout: 20_000 });
        await settled(page);
        // While one scrolls, every part of the page passes in front of every part of the yard. On a
        // team's page the lamp is near and bright: there every line has to be caught in front of it.
        const step = address === lonely ? 80 : 240;
        for (let y = 0, end = false; !end; y += step) {
          end = await scrollTo(page, y);
          await look(page, `${address}, ${width} pixels wide, scrolled by ${y}`);
          if (flat) return; // the panels blur the picture, and there is nothing bright in it
        }
      };
      for (const size of SIZES) {
        await stranger.setViewportSize(size);
        await readAll(stranger, "/sign-in?problem=expired", size.width);
        await carol.setViewportSize(size);
        for (const address of ["/", lonely, "/teams/checkout", "/activity"]) {
          await readAll(carol, address, size.width);
        }
        await carol.keyboard.press("Control+k");
        await expect(carol.getByRole("combobox", { name: "Go to a team" })).toBeFocused();
        await settled(carol);
        await look(carol, `the search, ${size.width} pixels wide`);
      }
      expect(weak).toEqual([]);
      expect(seen).toBeGreaterThan(flat ? 200 : 500); // otherwise this no longer finds the words
    });
  }
}

test("a person can work with the keyboard alone", async ({ visit }) => {
  const carol = await visit("carol");
  const address = await newTeam(carol, "Keys", { max: "viewer" });
  await carol.reload();
  const press = async (...keys: string[]) => {
    for (const key of keys) await carol.keyboard.press(key);
  };
  const reach = async (target: Locator) => {
    const there = () => target.evaluate((element) => element === document.activeElement);
    for (let i = 0; i < 12 && !(await there()); i++) await press("Tab");
    await expect(target).toBeFocused();
  };

  await expect(carol.getByRole("heading", { level: 1 })).toBeVisible();
  await press("Control+k");
  await expect(carol.getByRole("combobox", { name: "Go to a team" })).toBeFocused();
  await carol.keyboard.type(address.replace("/teams/", "")); // the address finds a team as well
  await press("Enter");
  await expect(carol.getByRole("heading", { name: "Keys" })).toBeVisible();
  await expect(carol.getByRole("main")).toBeFocused();

  await reach(carol.getByRole("button", { name: "Add someone" }));
  await press("Enter");
  await expect(carol.getByLabel("Email")).toBeFocused();
  await carol.keyboard.type("nina@example.com");
  await press("Enter");
  await expect(carol.getByRole("status")).toContainText("Added nina@example.com to Keys");

  const role = carol.getByRole("combobox", { name: "Role of max" });
  await reach(role);
  await press("Enter");
  await expect(carol.getByRole("option", { name: "Viewer" })).toBeFocused();
  await press("ArrowDown", "Enter");
  await expect(carol.getByRole("status")).toContainText("max is now developer in Keys.");
  await expect(role).toBeFocused();

  await press("Tab", "Enter");
  const question = carol.getByRole("alertdialog", { name: "Remove max from Keys?" });
  await expect(question.getByRole("button", { name: "Keep max" })).toBeFocused();
  await press("Escape");
  await expect(question).toBeHidden();
  await expect(carol.getByRole("button", { name: "Remove max" })).toBeFocused();
});

test("with reduced motion nothing moves", async ({ visit }) => {
  const [stranger, carol] = await Promise.all([
    visit(undefined, { calm: true }),
    visit("carol", { calm: true }),
  ]);
  const address = await newTeam(carol, "Calm", { max: "viewer" });
  for (const page of [stranger, carol]) {
    await page.reload();
    // From now on, write down everything that moves.
    await page.evaluate(() => {
      const moved = new Set<string>();
      Object.assign(window, { moved });
      const looks = new Set(["opacity", "color", "backgroundColor", "visibility"]);
      const about = new Set(["offset", "computedOffset", "easing", "composite"]);
      const heights = new Map<Element, Set<number>>();
      const look = () => {
        // A program can also make a row grow bit by bit. Then the browser knows of no animation.
        for (const row of document.querySelectorAll("li")) {
          const seen = heights.get(row) ?? new Set();
          heights.set(row, seen.add(row.offsetHeight));
          if (seen.size > 2) moved.add(`${row.className}: is ${[...seen].join()} pixels high`);
        }
        for (const { effect } of document.getAnimations()) {
          if (!(effect instanceof KeyframeEffect && effect.target)) continue;
          // After a millisecond it has arrived. Nobody sees that as a movement.
          if (Number(effect.getComputedTiming().activeDuration) <= 1) continue;
          const frames = effect.getKeyframes() as Record<string, unknown>[];
          const now = getComputedStyle(effect.target, effect.pseudoElement);
          for (const part of Object.keys(Object.assign({}, ...frames))) {
            // Neither is something that only gets paler or changes its colour.
            if (looks.has(part) || about.has(part)) continue;
            // It ends as it began, or one of our own rules keeps it switched off.
            const ways = new Set(frames.map((frame) => frame[part]));
            if (frames.length > 1 && ways.size === 1) continue;
            if (now[part as "filter"] === "none") continue;
            moved.add(`${effect.pseudoElement ?? effect.target.className}: ${part}`);
          }
        }
        requestAnimationFrame(look);
      };
      look();
    });
  }
  await carol.getByRole("button", { name: /^Roles changed/ }).click();
  await carol.getByRole("button", { name: "Switch to daylight" }).click();
  await carol.getByRole("navigation").locator(`a[href="${address}"]`).click();
  await expect(carol).toHaveURL(address);
  await carol.getByRole("button", { name: "Remove max" }).click();
  await carol.getByRole("alertdialog").getByRole("button", { name: "Remove max" }).click();
  await expect(carol.getByRole("status")).toContainText("Removed max from Calm.");
  await carol.waitForTimeout(1_000);
  for (const page of [stranger, carol]) {
    const moved = () => [...(window as unknown as { moved: Set<string> }).moved];
    expect(await page.evaluate(moved)).toEqual([]);
  }
});

test("whatever moves by itself comes to rest", async ({ visit }) => {
  // An overview stays open all day. A picture that is drawn again and again keeps the graphics
  // chip awake, and nobody can read next to something that never stops moving.
  type Pictures = { asked: number; last: number; looked: number };
  for (const page of [
    await visit(undefined, { live: true }),
    await visit("carol", { live: true }),
  ]) {
    await page.addInitScript(() => {
      const pictures = { asked: 0, last: 0, looked: 0 };
      Object.assign(window, { pictures });
      const ask = window.requestAnimationFrame;
      window.requestAnimationFrame = (draw) => {
        pictures.asked += 1;
        pictures.last = performance.now();
        return ask(draw);
      };
      const looks = () => Object.assign(pictures, { looked: performance.now() });
      addEventListener("pointermove", looks, true);
    });
    await page.reload();
    const canDraw = await page.evaluate(() => {
      const quickly = { failIfMajorPerformanceCaveat: true };
      return document.createElement("canvas").getContext("webgl2", quickly) !== null;
    });
    const yard = page.locator(canDraw ? ".yard-host[data-live]" : ".yard-still");
    await expect(yard).toBeVisible({ timeout: 20_000 });

    const pictures = () =>
      page.evaluate(() => {
        const { asked, last, looked } = (window as unknown as { pictures: Pictures }).pictures;
        return { asked, moved: last - looked, still: performance.now() - last };
      });
    const rests = async () => {
      const { asked, moved, still } = await pictures();
      return asked > 0 && moved > 0 && still > 1_000;
    };
    await expect.poll(rests, { timeout: 20_000 }).toBe(true);
    if (!canDraw) continue;
    await page.mouse.move(900, 200); // somebody looks at the yard
    await expect.poll(rests, { timeout: 20_000 }).toBe(true);
    const { moved } = await pictures();
    expect(moved).toBeGreaterThan(1_000);
    expect(moved).toBeLessThan(8_000); // five seconds, and a few slow pictures without a chip
  }
});

test("in high contrast, windows are solid and buttons have a shape", async ({ visit }) => {
  const carol = await visit("carol");
  await carol.emulateMedia({ forcedColors: "active" });
  const look = (part: Locator, what: string) =>
    part.evaluate((element, what) => getComputedStyle(element).getPropertyValue(what), what);
  const solid = async (part: Locator) =>
    expect(await look(part, "background-color")).toMatch(/^rgb\(/); // rgba: see-through

  await expect(carol.locator(".yard")).toBeHidden(); // words need a plain ground
  await solid(carol.getByRole("complementary"));
  await solid(carol.getByRole("region", { name: "Changes to the teams" }));
  await carol.getByRole("button", { name: /^Carol/ }).click();
  await solid(carol.getByRole("menu"));
  await carol.keyboard.press("Escape");
  await carol.locator(".bar").getByRole("button", { name: "New team" }).click();
  const window = carol.getByRole("dialog", { name: "New team" });
  await solid(window);
  expect(await look(window.getByRole("button", { name: "Create team" }), "border-width")).toBe(
    "1px",
  );
  // Only the chosen colour has a ring.
  const rings = window.locator("fieldset label");
  const chosen = await look(rings.filter({ has: carol.locator(":checked") }), "border-color");
  const others = rings.filter({ hasNot: carol.locator(":checked") });
  for (const ring of await others.all()) expect(await look(ring, "border-color")).not.toBe(chosen);
});

test("the yard and the change to daylight work in this browser", async ({ visit }) => {
  const carol = await visit("carol");
  // Live, or a still picture where the browser cannot draw in 3D. Never an empty place.
  const yard = carol.locator(".yard-host[data-live], .yard-still").first();
  await expect(yard).toBeVisible({ timeout: 20_000 });
  await carol.getByRole("button", { name: "Switch to daylight" }).click();
  await expect(carol.locator("html")).toHaveClass("day");
  await expect(carol.getByRole("button", { name: "Switch to night" })).toBeVisible();
  await carol.getByRole("navigation").getByRole("link", { name: "Mobile" }).click();
  await expect(carol.getByRole("heading", { name: "Mobile" })).toBeVisible();
  await expect(yard).toBeVisible();
  await carol.reload();
  await expect(carol.locator("html")).toHaveClass("day");
});

test("nothing is cut off on a small phone, even with the longest names", async ({ visit }) => {
  const carol = await visit("carol");
  const name = `${"W".repeat(60)} ${"Quartermaster ".repeat(2)}team`;
  const longest = `${"x".repeat(60)}@${"y".repeat(60)}.example`;
  const address = await newTeam(carol, name, { max: "maintainer", [longest]: "maintainer" });
  await carol.setViewportSize({ width: 320, height: 640 });
  for (const page of ["/", address, "/activity"]) {
    await carol.goto(page);
    await expect(carol.getByRole("main").getByText(name).first()).toBeVisible();
    const tooWide = await carol.evaluate(() => {
      const main = document.querySelector("main") as HTMLElement;
      const buttons = [...document.querySelectorAll<HTMLElement>("main button, main .button")];
      return [document.documentElement, main, ...buttons]
        .filter((box) => box.scrollWidth > box.clientWidth + 1)
        .map((box) => box.textContent?.slice(0, 60) ?? box.tagName);
    });
    expect(tooWide).toEqual([]);
  }
});
