/** The parts of a 20-foot shipping container, built from numbers. All sizes are in metres. */

import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  Float32BufferAttribute,
  SRGBColorSpace,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const LENGTH = 6.06;
export const WIDTH = 2.44;
export const HEIGHT = 2.59;

const POST = 0.17; // the four corner posts
const RAIL = 0.15; // the beams between them
const PANEL = { length: LENGTH - 2 * POST, height: HEIGHT - 2 * RAIL };

/** Folded sheet steel: seen from above, the wall goes out, in, out, in. */
function folded(length: number, height: number, fold = 0.4, depth = 0.06): BufferGeometry {
  const count = Math.round(length / fold);
  const step = length / count;
  const line: [x: number, z: number][] = [];
  for (let i = 0; i < count; i++) {
    const x = i * step - length / 2;
    line.push([x, 0], [x + step * 0.34, 0], [x + step * 0.5, -depth], [x + step * 0.84, -depth]);
  }
  line.push([length / 2, 0]);

  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  line.slice(1).forEach(([x2, z2], i) => {
    const [x1, z1] = line[i] as [number, number];
    const width = Math.hypot(x2 - x1, z2 - z1);
    for (const [x, z] of [
      [x1, z1],
      [x2, z2],
    ] as const) {
      for (const y of [-height / 2, height / 2]) {
        position.push(x, y, z);
        normal.push((z1 - z2) / width, 0, (x2 - x1) / width);
        uv.push(x / length + 0.5, y / height + 0.5);
        const light = (z < 0 ? 0.62 : 1) * (y > 0 ? 1 : 0.86);
        color.push(light, light, light);
      }
    }
    const v = i * 4;
    index.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
  });
  const sheet = new BufferGeometry();
  sheet.setAttribute("position", new Float32BufferAttribute(position, 3));
  sheet.setAttribute("normal", new Float32BufferAttribute(normal, 3));
  sheet.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  sheet.setAttribute("color", new Float32BufferAttribute(color, 3));
  sheet.setIndex(index);
  return sheet;
}

function box(width: number, height: number, depth: number, x = 0, y = 0, z = 0) {
  return white(new BoxGeometry(width, height, depth).translate(x, y, z));
}

function white(part: BufferGeometry): BufferGeometry {
  const corners = part.getAttribute("position").count;
  part.setAttribute("color", new Float32BufferAttribute(new Array(corners * 3).fill(1), 3));
  return part;
}

const BOTH = [-1, 1];

/** Everything that wears the team's colour. The middle of the floor is at 0, 0, 0. */
export function paintedSteel(): BufferGeometry {
  const end = { x: LENGTH / 2 - 0.05, width: WIDTH - 2 * POST };
  const parts = [
    folded(PANEL.length, PANEL.height).translate(0, 0, WIDTH / 2 - 0.03),
    folded(PANEL.length, PANEL.height)
      .rotateY(Math.PI)
      .translate(0, 0, 0.03 - WIDTH / 2),
    folded(end.width, PANEL.height)
      .rotateY(-Math.PI / 2)
      .translate(-end.x, 0, 0),
    folded(LENGTH - 0.3, WIDTH - 0.2, 0.55, 0.025)
      .rotateX(-Math.PI / 2)
      .translate(0, HEIGHT / 2 - 0.02, 0),
  ];
  parts.push(box(LENGTH - 0.2, 0.06, WIDTH - 0.2, 0, 0.1 - HEIGHT / 2, 0)); // the floor
  for (const z of BOTH) {
    for (const x of BOTH) {
      parts.push(box(POST, HEIGHT, POST, (x * (LENGTH - POST)) / 2, 0, (z * (WIDTH - POST)) / 2));
    }
    for (const y of BOTH) {
      parts.push(
        box(LENGTH, RAIL, 0.1, 0, (y * (HEIGHT - RAIL)) / 2, (z * (WIDTH - 0.1)) / 2),
        box(0.1, RAIL, WIDTH, (z * (LENGTH - 0.1)) / 2, (y * (HEIGHT - RAIL)) / 2, 0),
      );
    }
    // One of the two doors, with three pressed ribs.
    const door = end.width / 2 - 0.02;
    parts.push(box(0.05, PANEL.height, door, end.x - 0.02, 0, (z * (door + 0.03)) / 2));
    for (const y of [-0.62, 0, 0.62]) {
      parts.push(box(0.03, 0.34, door - 0.16, end.x + 0.012, y, (z * (door + 0.03)) / 2));
    }
  }
  return merge(parts).translate(0, HEIGHT / 2, 0);
}

/** Corner castings, which cranes and other containers lock into, and the bars of the doors. */
export function bareSteel(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (const x of BOTH) {
    for (const y of BOTH) {
      for (const z of BOTH) {
        parts.push(
          box(
            0.24,
            0.15,
            0.21,
            x * (LENGTH / 2 - 0.105),
            y * (HEIGHT / 2 - 0.06),
            z * (WIDTH / 2 - 0.09),
          ),
        );
      }
    }
  }
  for (const z of [-0.78, -0.3, 0.3, 0.78]) {
    const x = LENGTH / 2 + 0.02;
    parts.push(white(new CylinderGeometry(0.024, 0.024, PANEL.height, 8).translate(x, 0, z)));
    parts.push(box(0.03, 0.05, 0.3, x + 0.02, -0.24, z + (z > 0 ? -0.12 : 0.12)));
  }
  return merge(parts).translate(0, HEIGHT / 2, 0);
}

/** The long wall once more, a finger's breadth in front, to carry the lettering. */
export const letteringWall = () =>
  folded(PANEL.length, PANEL.height).translate(0, HEIGHT / 2, WIDTH / 2 - 0.022);

function merge(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

/** The name, as large as it fits, painted on a clear sheet with the shape of the long wall. */
export function lettering(name: string, ink: string): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = Math.round((canvas.width * PANEL.height) / PANEL.length);
  // Drawn by the processor: fetching it back from the graphics chip would stop everything for a moment.
  const pen = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  pen.fillStyle = ink;
  pen.textBaseline = "middle";
  const room = canvas.width * 0.86;
  const font = (size: number) => `700 expanded ${size}px "Mona Sans Variable"`;

  let lines = [name];
  let size = 184;
  const widest = () => {
    pen.font = font(size);
    return Math.max(...lines.map((line) => pen.measureText(line).width));
  };
  if (widest() > room * 1.7 && name.includes(" ")) lines = inTwo(name);
  size = Math.max(52, Math.min(size, Math.floor((size * room) / widest())));
  if (widest() > room) lines = inThree(name, room, pen);
  lines.forEach((line, i) => {
    const y = canvas.height / 2 + (i - (lines.length - 1) / 2) * size * 1.02;
    pen.fillText(line, canvas.width * 0.07, y);
  });

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Break a long name at the space nearest to its middle. */
function inTwo(name: string): string[] {
  const middle = name.length / 2;
  const spaces = [...name.matchAll(/ /g)].map((match) => match.index);
  const at = spaces.reduce((a, b) => (Math.abs(b - middle) < Math.abs(a - middle) ? b : a));
  return [name.slice(0, at), name.slice(at + 1)];
}

/** Too long for two lines: whole words as long as they fit, and the third line may break off. */
function inThree(name: string, room: number, pen: CanvasRenderingContext2D): string[] {
  const lines: string[] = [];
  for (const word of name.split(" ")) {
    const longer = `${lines.at(-1)} ${word}`;
    const fits = pen.measureText(longer).width <= room || lines.length === 3;
    if (lines.length > 0 && fits) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines.map((line) => shorten(line, room, pen));
}

function shorten(line: string, room: number, pen: CanvasRenderingContext2D): string {
  if (pen.measureText(line).width <= room) return line;
  let end = line.length;
  while (end > 1 && pen.measureText(`${line.slice(0, end)}…`).width > room) end--;
  return `${line.slice(0, end).trimEnd()}…`;
}
