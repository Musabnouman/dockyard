/**
 * Thin strands of goo that creep over the page from one corner to the opposite one.
 *
 * They come like a ring that gets wider and wider around a point behind the first corner. A strand
 * splits where there is room, and where two meet they become one. Threads between neighbours and
 * short feelers into the gaps turn them into a net. Every piece knows when the tip comes past: the
 * animation needs nothing else.
 */

/** Numbers per piece: x and y of both ends, the time the tip passes them, the thickness there. */
export const NUMBERS = 8;

/** The whole change runs from 0 to 1. This is when things happen at the first corner. */
export const TIMES = {
  /** The body closes over the strands. */
  body: 0.12,
  /** Under it, hidden, the new page begins. */
  border: 0.225,
  /** The body begins to let the new page through, and is gone. */
  thin: 0.24,
  gone: 0.36,
  /** All of that happens so much later at the opposite corner. */
  way: 0.64,
};

/** Pixels between two points of a strand. */
const STEP = 7;

export interface Way {
  /** Width and height of the page. All lengths are in its pixels. */
  page: [number, number];
  /** The middle of the ring. */
  center: [number, number];
  /** From there to the first corner. */
  near: number;
  /** From the first corner to the opposite one, and the direction of that line. */
  length: number;
  angle: number;
}

/** The way from a corner, given as 0 or 1 across and down, to the opposite one. */
export function wayFrom(corner: readonly [number, number], page: [number, number]): Way {
  const [right, down] = [page[0] * (1 - 2 * corner[0]), page[1] * (1 - 2 * corner[1])];
  const length = Math.hypot(right, down);
  const behind = 0.35;
  return {
    page,
    center: [page[0] * corner[0] - right * behind, page[1] * corner[1] - down * behind],
    near: length * behind,
    length,
    angle: Math.atan2(down, right),
  };
}

/** `u` is how far the ring has come since the first corner, `v` a place along the ring. */
interface Point {
  u: number;
  v: number;
  time: number;
}

interface Strand extends Point {
  slope: number;
  thick: number;
  /** How thick it is just here: it has lumps. */
  swollen: number;
  /** Makes every strand wander in its own way. */
  mood: number;
  /** Ahead of the others, or behind them. */
  lead: number;
  /** Steps until it may meet others: it has just split off. */
  young: number;
  aside: number;
  past: Point[];
}

/** Random numbers that can be repeated: the same seed always grows the same net. */
export function dice(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = state;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function grow(way: Way, seed: number): Float32Array {
  const random = dice(seed);
  const between = (low: number, high: number) => low + (high - low) * random();
  const bends = hills(150, random);
  const kinks = hills(42, random);
  const lunges = hills(74, random);
  const rooms = hills(110, random);
  const [from, to] = spread(way);

  const pieces: number[] = [];
  const put = (a: Point, b: Point, thickA: number, thickB: number) => {
    const [start, end] = [place(way, a), place(way, b)];
    if (!start.seen && !end.seen) return;
    pieces.push(start.x, start.y, end.x, end.y, a.time, b.time, thickA, thickB);
  };

  /** The time a tip needs for a stretch of its way. */
  const takes = (distance: number) => (TIMES.way * distance) / way.length;

  let strands: Strand[] = [];
  let u = -STEP * 2;
  for (let v = from * (way.near + u); v < to * (way.near + u); v += between(15, 44)) {
    // A few run far ahead of the others: the arms that it reaches out with
    const arm = random() < 0.15;
    const lead = arm ? between(-0.075, -0.045) : between(-0.03, 0.05);
    const thick = arm ? between(3.2, 4.6) : 1.5 + 2.9 * random() ** 2;
    strands.push({
      ...{ u, v, time: Math.max(0, lead), slope: 0, lead, thick, swollen: thick },
      ...{ mood: between(0, 2), young: 0, aside: 0, past: [] },
    });
  }

  for (; u < way.length + STEP; u += STEP) {
    const radius = way.near + u;
    const [low, high] = [from * radius, to * radius];

    // 1. Every strand goes one step on
    for (const s of strands) {
      const here = { u: s.u, v: s.v, time: s.time };
      const own = s.v + s.mood * 3000;
      const pull = (bends(u, s.v) - 0.5) * 3.2 + (kinks(u, own) - 0.5) * 2.8;
      s.slope += (pull + s.aside * Math.max(0, s.young) * 0.24 - s.slope) * 0.34;
      s.u += STEP;
      s.v = ((s.v + s.slope * STEP) * (radius + STEP)) / radius;
      // Not evenly: it hesitates and lunges
      const hurry = 2 ** ((lunges(u, own) - 0.5) * 3.4);
      s.time += takes(STEP * Math.hypot(1, s.slope)) * hurry;
      s.time += (takes(Math.max(0, s.u)) + s.lead - s.time) * 0.07;
      s.time = Math.max(s.time, here.time + 0.0002);
      s.young--;
      s.past.push(here);
      const swollen = s.thick * (0.7 + 0.6 * lunges(s.u * 1.7, own));
      put(here, s, s.swollen, swollen);
      s.swollen = swollen;
      if (s.past.length % 4 === 0 && random() < (4 * STEP) / 95) feeler(s);
    }

    // 2. Where two meet, the thinner one runs into the other
    strands.sort((a, b) => a.v - b.v);
    const left: Strand[] = [];
    for (const s of strands) {
      const last = left.at(-1);
      if (!last || s.v - last.v > 6 || s.young > 0 || last.young > 0) {
        if (s.v > low - 60 && s.v < high + 60) left.push(s);
        continue;
      }
      const [stays, ends] = s.thick > last.thick ? [s, last] : [last, s];
      const ahead = STEP * 1.6;
      const meet = {
        u: ends.u + ahead,
        v: stays.v + stays.slope * ahead,
        time: ends.time + takes(ahead),
      };
      put(ends, meet, ends.swollen, ends.swollen * 0.8);
      stays.thick = Math.min(4.6, Math.hypot(stays.thick, ends.thick * 0.5));
      left[left.length - 1] = stays;
    }

    // 3. Where the gap gets wide, one splits, and now and then a thread reaches across
    strands = [];
    for (let i = -1; i < left.length; i++) {
      const [before, after] = [left[i], left[i + 1]];
      if (before) strands.push(before);
      if ((before?.young ?? 0) > 0 || (after?.young ?? 0) > 0) continue;
      const gap = (after?.v ?? high) - (before?.v ?? low);
      if (gap > 24 + 46 * rooms(u, (before?.v ?? low) + gap / 2)) {
        const up = after === undefined || (before !== undefined && random() < 0.5);
        const parent = up ? before : after;
        if (parent) strands.push(child(parent, up ? 1 : -1));
      } else if (before && after && random() < STEP / 120) {
        if (random() < 0.5) thread(before, after);
        else thread(after, before);
      }
    }
  }
  return Float32Array.from(pieces);

  function child(parent: Strand, aside: number): Strand {
    const thick = Math.max(1.2, parent.thick * between(0.5, 0.9));
    parent.thick *= 0.95;
    const lead = Math.min(0.05, parent.lead + between(-0.01, 0.045));
    return {
      ...{ ...parent, aside, thick, swollen: thick, young: 7, mood: between(0, 2), past: [] },
      ...{ slope: parent.slope + aside * between(0.7, 1.5), lead },
    };
  }

  /** From a place on one strand to its neighbour a little further on. Thinnest in the middle. */
  function thread(start: Strand, end: Strand) {
    const a = start.past.at(-Math.round(between(2, 7)));
    if (!a) return;
    const thick = between(1, 1.7);
    const lean = between(0.2, 0.8);
    const steps = 6;
    let last: Point = a;
    for (let i = 1; i <= steps; i++) {
      const s = i / steps;
      const soft = s * s * (3 - 2 * s) * lean + s * (1 - lean);
      const [x, y] = [a.u + (end.u - a.u) * s, a.v + (end.v - a.v) * soft];
      const distance = Math.hypot(x - last.u, y - last.v);
      const next = { u: x, v: y, time: last.time + takes(distance) * 1.25 };
      const at = (t: number) => thick * (0.62 + 1.5 * (t - 0.5) ** 2);
      put(last, next, at((i - 1) / steps), at(s));
      last = next;
    }
  }

  /** A short one that feels its way into the gap and ends in a point. */
  function feeler(start: Strand) {
    const side = random() < 0.5 ? 1 : -1;
    let angle = Math.atan(start.slope) + side * between(0.5, 1.15);
    const curl = -side * between(-0.012, 0.05);
    const steps = Math.round(between(3, 9));
    const slow = between(1.3, 2.6);
    let last: Point = { u: start.u, v: start.v, time: start.time };
    for (let i = 1; i <= steps; i++) {
      const next = {
        u: last.u + Math.cos(angle) * 5,
        v: last.v + Math.sin(angle) * 5,
        time: last.time + takes(5) * slow,
      };
      const at = (t: number) => Math.max(0.25, start.thick * 0.62 * (1 - t));
      put(last, next, at((i - 1) / steps), at(i / steps));
      angle += curl * 5;
      last = next;
    }
  }
}

/** Where a point is on the page, and whether anybody can see it. */
function place({ page, center, near, angle }: Way, { u, v }: Point) {
  const turn = angle + v / (near + u);
  const x = center[0] + Math.cos(turn) * (near + u);
  const y = center[1] + Math.sin(turn) * (near + u);
  return { x, y, seen: x > -40 && y > -40 && x < page[0] + 40 && y < page[1] + 40 };
}

/** The part of the ring that ever touches the page: two angles, seen from its middle. */
function spread({ page: [width, height], center, near, angle }: Way): [number, number] {
  const turns = [0, width].flatMap((x) =>
    [0, height].map((y) => {
      const turn = Math.atan2(y - center[1], x - center[0]) - angle;
      return Math.atan2(Math.sin(turn), Math.cos(turn));
    }),
  );
  const margin = 40 / near;
  return [Math.min(...turns) - margin, Math.max(...turns) + margin];
}

/** Smooth random hills between 0 and 1, about so many pixels wide. */
function hills(size: number, random: () => number): (x: number, y: number) => number {
  const grid = Float32Array.from({ length: 64 * 64 }, random);
  const at = (x: number, y: number) => grid[(y & 63) * 64 + (x & 63)] as number;
  const soft = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const [ix, iy] = [Math.floor(x / size), Math.floor(y / size)];
    const [fx, fy] = [soft(x / size - ix), soft(y / size - iy)];
    const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * fx;
    const low = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * fx;
    return top + (low - top) * fy;
  };
}
