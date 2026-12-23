/** Things that must hold for every person and every screen. */

import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { newTeam, test } from "./people";

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`every page and state is accessible in ${colorScheme} mode`, async ({ visit }) => {
    const [stranger, carol] = await Promise.all([visit(), visit("carol")]);
    await Promise.all([
      stranger.emulateMedia({ colorScheme }),
      carol.emulateMedia({ colorScheme }),
    ]);

    await stranger.goto("/sign-in?problem=expired");
    await expect(stranger.getByRole("alert")).toBeVisible();
    await expectAccessible(stranger);

    await carol.getByRole("button", { name: "Create team" }).click();
    await expect(carol.getByText("Give the team a name.")).toBeVisible();
    await expectAccessible(carol);

    await carol.goto(await newTeam(carol, "Ada", { lea: "maintainer", max: "viewer" }));
    await carol.getByRole("button", { name: "Change max" }).click();
    await expectAccessible(carol);
    await carol.getByRole("button", { name: "Save role" }).click();
    await expect(carol.getByRole("status")).toContainText("max is now a viewer in Ada.");
    await carol.getByRole("button", { name: "Change lea" }).click();
    await carol.getByRole("button", { name: "Remove from team" }).click();
    await expect(carol.getByRole("alert")).toContainText("Ada will have no maintainer.");
    await expectAccessible(carol);

    await carol.goto("/teams/no-such-team");
    await expect(carol.getByRole("heading", { name: "No such team" })).toBeVisible();
    await expectAccessible(carol);
  });
}

test("a person can work with the keyboard alone", async ({ visit }) => {
  const carol = await visit("carol");
  await carol.goto(await newTeam(carol, "Keys", { max: "viewer" }));
  await expect(carol.getByRole("heading", { name: "Keys" })).toBeVisible();
  const press = async (...keys: string[]) => {
    for (const key of keys) await carol.keyboard.press(key);
  };
  await press("Tab");
  await expect(carol.getByRole("link", { name: "Skip to the content" })).toBeFocused();
  await press("Enter", "Tab");
  await expect(carol.getByRole("button", { name: "Change max" })).toBeFocused();
  await press("Enter", "ArrowDown", "Enter"); // open, choose the next role, save
  await expect(carol.getByRole("status")).toContainText("max is now a developer in Keys.");
  await expect(carol.getByRole("button", { name: "Change max" })).toBeFocused();
  await press("Tab");
  await carol.keyboard.type("lea@example.com");
  await press("Enter");
  await expect(carol.getByRole("status")).toContainText("Added lea@example.com to Keys");
});

test("with reduced motion nothing moves", async ({ visit }) => {
  const [stranger, carol] = await Promise.all([visit(), visit("carol")]);
  const address = await newTeam(carol, "Calm", { max: "viewer" });
  for (const page of [stranger, carol]) {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    // From now on, write down everything that moves.
    await page.evaluate(() => {
      const moved: string[] = [];
      Object.assign(window, { moved });
      const look = () => {
        for (const animation of document.getAnimations()) {
          // A page that waits long for its answer gets paler. That is not a movement.
          if (animation instanceof CSSTransition && animation.transitionProperty === "opacity")
            continue;
          const effect = animation.effect as KeyframeEffect;
          // Neither is one that takes no time: React uses those as switches.
          if (effect.getComputedTiming().activeDuration === 0) continue;
          moved.push(effect.pseudoElement ?? effect.target?.outerHTML ?? "?");
        }
        if (document.querySelector(".hoist canvas")) moved.push("flags in the wind");
        requestAnimationFrame(look);
      };
      look();
    });
  }
  await carol.locator(`a[href="${address}"]`).click();
  await carol.getByRole("button", { name: "Change max" }).click();
  await carol.getByRole("button", { name: "Cancel" }).click();
  await carol.waitForTimeout(1_000); // the wind would have come by now
  for (const page of [stranger, carol]) {
    expect(await page.evaluate(() => (window as unknown as { moved: string[] }).moved)).toEqual([]);
  }
});

test("nothing is cut off on a small phone, even with a very long name", async ({ visit }) => {
  const carol = await visit("carol");
  const name = `${"W".repeat(60)} ${"Quartermaster ".repeat(2)}team`;
  const address = await newTeam(carol, name, { max: "maintainer" });
  await carol.setViewportSize({ width: 320, height: 640 });
  for (const page of ["/", address]) {
    await carol.goto(page);
    await expect(carol.getByText(name).first()).toBeVisible();
    const overflow = () => document.documentElement.scrollWidth - window.innerWidth;
    expect(await carol.evaluate(overflow)).toBeLessThanOrEqual(0);
  }
});
