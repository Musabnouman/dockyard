/** What moves: that it does, that it stops, and that nobody depends on it. */

import { expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";
import { Glide } from "../src/components/Glide";
import { Hoist } from "../src/components/Hoist";
import "../src/styles.css";

const rope = () => render(<Hoist address="payments" layout="rope" />);
const pause = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

test("flags fly, and are at rest within five seconds", async () => {
  const start = performance.now();
  const { container } = await rope();
  const hoist = container.querySelector<HTMLElement>(".hoist");
  await expect.poll(() => hoist?.dataset.flying).toBe("");

  const frames = vi.spyOn(window, "requestAnimationFrame");
  await pause(100);
  expect(frames).toHaveBeenCalled();
  while (frames.mock.calls.length > 0) {
    frames.mockClear();
    await pause(100);
  }
  expect(performance.now() - start).toBeLessThan(5_000);
  expect(hoist?.dataset.flying).toBe(""); // at rest it is still cloth
});

test("without WebGL the flat flags simply stay", async () => {
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  const { container } = await rope();
  await expect.poll(() => canvas.mock.calls.length).toBe(1);
  await pause(800); // longer than the wind waits
  expect(container.querySelector("canvas")).toBeNull();
  const flags = [...container.querySelectorAll(".flag")];
  expect(flags.map((flag) => getComputedStyle(flag).opacity)).toEqual(["1", "1", "1"]);
});

test("a flag that is taken down frees the graphics card", async () => {
  // Browsers allow about 16 at a time. Without this, the 17th team page would go wrong.
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
  const page = await rope();
  await expect.poll(() => canvas.mock.results.length).toBe(1);
  const graphics = canvas.mock.results[0]?.value as WebGL2RenderingContext;
  expect(graphics.isContextLost()).toBe(false);
  await page.unmount();
  await expect.poll(() => graphics.isContextLost()).toBe(true);
});

test("a list with a hundred teams stays flat, because its flags are too small for wind", async () => {
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
  await render(<Hoist address="payments" layout="row" />);
  await pause(300);
  expect(canvas).not.toHaveBeenCalled();
});

test("rows are in their new place at once, and only the picture catches up", async () => {
  const list = (...names: string[]) => (
    <Glide className="">
      {names.map((name) => (
        <p key={name} data-glide>
          {name}
        </p>
      ))}
    </Glide>
  );
  const page = await render(list("Ada", "Ben", "Cleo"));
  const ben = page.getByText("Ben").element() as HTMLElement;
  const [oldPlace, seenBefore] = [ben.offsetTop, ben.getBoundingClientRect().top];

  await page.rerender(list("Ben", "Cleo", "Dora"));
  expect(ben.offsetTop).toBeLessThan(oldPlace); // the page has changed ...
  const [glide] = ben.getAnimations();
  glide?.pause();
  if (glide) glide.currentTime = 0;
  expect(ben.getBoundingClientRect().top).toBeCloseTo(seenBefore, 0); // ... the eye starts where it was
  expect(page.getByText("Dora").element().getAnimations()).toHaveLength(1);
});
