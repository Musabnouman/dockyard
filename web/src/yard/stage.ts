/**
 * The yard, live. One is enough for the whole app: it moves from page to page. Starting one takes
 * a while, and in the same yard the camera can fly from one page to the next.
 */

import { shine } from "./rays";
import { createYard, type View } from "./scene";
import { DOCKYARD } from "./views";

export type Stage = Awaited<ReturnType<typeof openStage>>;

const FLIGHT = 0.95; // seconds from one page to the next

/** Fails if the browser cannot draw in 3D. */
export async function openStage() {
  // The names are painted on the containers, so their letters have to be there first.
  await document.fonts.load('700 expanded 100px "Mona Sans Variable"');
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [canvas, rays] = [document.createElement("canvas"), document.createElement("canvas")];
  canvas.className = "yard-canvas";
  rays.className = "yard-rays";
  const yard = createYard(canvas, { still });
  await new Promise((done) => setTimeout(done)); // whatever the page has to do comes first
  const light = shine(rays, still);
  const lost = new Promise<void>((done) => {
    for (const one of [canvas, rays]) {
      one.addEventListener("webglcontextlost", () => done(), { once: true });
    }
  });
  let isNight = true;
  let live = false; // something has been drawn
  let host: HTMLElement | null = null;

  return {
    /** The graphics chip has taken the pictures back. It may do so at any time, after sleep too. */
    lost,
    /** Move into this part of a page and show it this view. */
    async enter(next: HTMLElement, view: View, night: boolean) {
      if (host !== next) {
        host = next;
        next.append(rays, canvas);
      }
      this.setNight(night, 0);
      light.wake();
      yard.show({ ...view, seconds: FLIGHT });
      if (view.only === DOCKYARD.id) yard.bring(DOCKYARD.id, 0.9);
      // The first picture fades in over the still one. From then on the yard is simply there.
      if (!live) await yard.drawn();
      live = true;
      next.dataset.live = "";
    },
    /** The same page, but its shape or its teams have changed. */
    show(view: View) {
      yard.show({ ...view, seconds: 0 });
      if (view.only === DOCKYARD.id) yard.hang(DOCKYARD.id, 0.9);
    },
    leave(old: HTMLElement) {
      if (host !== old) return; // already on the next page
      host = null;
      canvas.remove();
      rays.remove();
    },
    /** The eye follows the pointer a little. */
    lookAround(x: number, y: number) {
      const { left, top, width, height } = canvas.getBoundingClientRect();
      const inside = (share: number) => Math.max(-1, Math.min(1, 2 * share - 1));
      yard.lookAround(inside((x - left) / width), inside((y - top) / height));
      light.wake();
    },
    setNight(night: boolean, seconds: number) {
      if (night === isNight) return;
      isNight = night;
      light.wake();
      yard.setNight(night, seconds);
    },
    /** The crane brings this one. */
    setDown: yard.setDown,
    mark: yard.mark,
    at: yard.at,
    close() {
      light.stop();
      yard.dispose();
    },
  };
}
