/**
 * The switch between night and day. The dark page is black goo: it comes out of the corner next to
 * the button, reaches over the light page with thin strands and pulls itself along them to the
 * opposite corner. What it leaves behind is the dark page. By day it draws back into its corner.
 *
 * Meanwhile both pages are visible. The browser shows a picture of the old page together with the
 * new one, which it calls a view transition. The night is cut out as a circle that grows around the
 * same point as the goo, and the goo hides the line between the two.
 */
import { pass, type Values, WHOLE } from "../gl";
import { dice, grow, NUMBERS, TIMES, type Way, wayFrom } from "./growth";
import { FIELD, GOO, PIECE, REACH, STRANDS } from "./shaders";

export type Theme = "night" | "day";

/** Seconds from corner to corner on a page as large as a laptop's. A phone needs a little less. */
const SECONDS = 2.1;
const LAPTOP = 1700;
/** The strands are thin, so they need every dot of a normal screen. Huge ones get fewer. */
const MOST_DOTS = 1.5e6;

interface Spot {
  x: number;
  y: number;
}

export interface Goo {
  /** Until then `prepare` and `play` would hold up the page: the graphics driver is still busy. */
  compiled: Promise<unknown>;
  /** Is it on its way? Then the browser sends every click to the root of the page. */
  readonly running: boolean;
  /** Get everything ready while nobody waits. `from` is the middle of the button, in page pixels. */
  prepare(from: Spot): void;
  /** Go to the other side. Called again on the way, it turns around. */
  play(to: Theme, from: Spot, change: (to: Theme) => void): Promise<void>;
  /** Skip the rest of the way. */
  finish(): void;
  dispose(): void;
}

/** Null when the browser cannot draw it: then the page simply changes. */
export function createGoo(canvas: HTMLCanvasElement): Goo | null {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl?.getExtension("EXT_color_buffer_float")) return null;
  const putStrands = pass(gl, PIECE, STRANDS, SLOTS);
  const putField = pass(gl, WHOLE, FIELD, SLOTS);
  const putGoo = pass(gl, WHOLE, GOO, SLOTS);
  const passes = [putStrands, putField, putGoo];
  let works: boolean | null = null;

  const strands = texture(gl, SLOTS.strands, gl.NEAREST, gl.CLAMP_TO_EDGE);
  const shades = texture(gl, SLOTS.shades, gl.NEAREST, gl.CLAMP_TO_EDGE);
  const field = texture(gl, SLOTS.field, gl.NEAREST, gl.CLAMP_TO_EDGE);
  texture(gl, SLOTS.grain, gl.LINEAR, gl.REPEAT);
  const noise = makeGrain(128, dice(7));
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 128, 128, 0, gl.RGBA, gl.UNSIGNED_BYTE, noise);
  const target = gl.createFramebuffer();
  const depth = gl.createRenderbuffer();

  const pieces = gl.createBuffer();
  const shape = gl.createVertexArray();
  gl.bindVertexArray(shape);
  gl.bindBuffer(gl.ARRAY_BUFFER, pieces);
  for (const [place, offset] of [
    [0, 0],
    [1, 16],
  ] as const) {
    gl.enableVertexAttribArray(place);
    gl.vertexAttribPointer(place, 4, gl.FLOAT, false, NUMBERS * 4, offset);
    gl.vertexAttribDivisor(place, 1);
  }
  gl.bindVertexArray(null);

  let seed = Math.floor(Math.random() * 1e9);
  let ready: { corner: string; way: Way; values: Values } | null = null;
  function prepare(from: Spot) {
    const { clientWidth: width, clientHeight: height } = canvas;
    works ??= passes.every((one) => one.works());
    if (!gl || !works || !width || !height) return;
    const corner = [from.x > width / 2 ? 1 : 0, from.y > height / 2 ? 1 : 0] as const;
    if (ready?.corner === `${corner}` && `${ready.way.page}` === `${width},${height}`) return;
    const scale = Math.min(devicePixelRatio, Math.sqrt(MOST_DOTS / (width * height)));
    const [w, h] = [Math.round(width * scale), Math.round(height * scale)];
    if (canvas.width !== w || canvas.height !== h) {
      [canvas.width, canvas.height] = [w, h];
      for (const slot of [SLOTS.strands, SLOTS.shades]) {
        gl.activeTexture(gl.TEXTURE0 + slot);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      }
      gl.activeTexture(gl.TEXTURE0 + SLOTS.field);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, null);
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    }
    const way = wayFrom(corner, [width, height]);
    const values = {
      ...{ page: way.page, center: way.center, near: way.near, len: way.length },
      ...{ ahead: [Math.cos(way.angle), Math.sin(way.angle)], size: [w, h], scale },
    };
    ready = { corner: `${corner}`, way, values };

    gl.viewport(0, 0, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    const onto = (picture: WebGLTexture) =>
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picture, 0);
    const net = grow(way, seed++);
    gl.bindBuffer(gl.ARRAY_BUFFER, pieces);
    gl.bufferData(gl.ARRAY_BUFFER, net, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(shape);
    gl.enable(gl.DEPTH_TEST);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.clearColor(8, REACH, 1, 1);
    for (const [shade, picture] of [strands, shades].entries()) {
      onto(picture);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      putStrands({ ...values, shade });
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, net.length / NUMBERS);
    }
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
    onto(field);
    putField(values);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  const started = performance.now();
  function draw(time: number) {
    if (!gl || !ready) return;
    putGoo({ ...ready.values, time, clock: (performance.now() - started) / 1000 });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** 0 is all day, 1 is all night. */
  let goal = 0;
  let running: Promise<void> | null = null;
  let stop = () => {};

  async function run(way: Way, change: (to: Theme) => void) {
    const root = document.documentElement;
    const theme = (side: number) => (side ? "night" : "day");
    const first = goal;
    let moment = 1 - goal;
    let over = false;
    let night: Animation | null = null;
    draw(moment);
    canvas.style.visibility = "visible";
    root.dataset.goo = theme(first);
    const both = document.startViewTransition(() => change(theme(first)));
    stop = () => {
      if (over) return;
      over = true;
      ready = null; // the next one grows differently
      if (goal !== first) change(theme(goal));
      canvas.style.visibility = "hidden";
      delete root.dataset.goo;
      night?.cancel(); // it would cut the next picture too
      both.skipTransition();
    };
    // The browser may end it early, for example when the window changes its size
    both.finished.then(stop);
    await both.ready.catch(stop);
    if (over) return;

    const circle = (radius: number) =>
      `circle(${radius}px at ${way.center[0]}px ${way.center[1]}px)`;
    night = root.animate(
      { clipPath: [circle(way.near), circle(way.near + way.length)] },
      { duration: 1, pseudoElement: `::view-transition-${first ? "new" : "old"}(root)` },
    );
    night.pause();
    const seconds = SECONDS * Math.min(1.2, Math.max(0.75, Math.sqrt(way.length / LAPTOP)));
    let last = performance.now();
    while (!over && moment !== goal) {
      const time = crawl(moment);
      draw(time);
      night.currentTime = Math.min(1, Math.max(0, (time - TIMES.border) / TIMES.way));
      const now = await nextFrame();
      // After a hiccup go on where it stopped, do not jump
      const passed = Math.min(0.034, (now - last) / 1000) / seconds;
      last = now;
      moment = goal ? Math.min(1, moment + passed) : Math.max(0, moment - passed);
    }
    stop();
  }

  return {
    compiled: Promise.all(passes.map((one) => one.compiled)),
    prepare,
    get running() {
      return running !== null;
    },
    play(to, from, change) {
      goal = to === "night" ? 1 : 0;
      if (running) return running;
      if ("startViewTransition" in document) prepare(from);
      if (!ready) {
        change(to);
        return Promise.resolve();
      }
      running = run(ready.way, change).finally(() => {
        running = null;
      });
      return running;
    },
    finish: () => stop(),
    dispose() {
      stop();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

/** Like something alive: it lunges, hesitates and lunges again. */
function crawl(moment: number): number {
  const lunges = 3 * 2 * Math.PI;
  return moment + (0.4 * Math.sin(lunges * moment)) / lunges;
}

const nextFrame = () => new Promise<number>((done) => requestAnimationFrame(done));

const SLOTS = { strands: 0, field: 1, grain: 2, shades: 3 };

function texture(gl: WebGL2RenderingContext, slot: number, filter: number, edge: number) {
  const made = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + slot);
  gl.bindTexture(gl.TEXTURE_2D, made);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, edge);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, edge);
  return made;
}

/** Four layers of soft random spots that repeat without a seam. */
function makeGrain(size: number, random: () => number): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const soft = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  for (let layer = 0; layer < 4; layer++) {
    const sum = new Float32Array(size * size);
    for (const [cells, weight] of [
      [6, 0.62],
      [12, 0.27],
      [24, 0.11],
    ] as const) {
      const grid = Float32Array.from({ length: cells * cells }, random);
      const at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)] as number;
      for (let k = 0; k < sum.length; k++) {
        const [x, y] = [((k % size) / size) * cells, (Math.floor(k / size) / size) * cells];
        const [ix, iy] = [Math.floor(x), Math.floor(y)];
        const [fx, fy] = [soft(x - ix), soft(y - iy)];
        const top = at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx;
        const low = at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx;
        sum[k] = (sum[k] as number) + (top * (1 - fy) + low * fy) * weight;
      }
    }
    for (let k = 0; k < sum.length; k++) out[k * 4 + layer] = Math.round((sum[k] as number) * 255);
  }
  return out;
}
