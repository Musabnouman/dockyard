/**
 * What lies across the water: a harbour with its cranes. At night only its lamps, soft because the
 * eye rests on the containers in front of them, and their light on the water. By day its outlines
 * in the haze. One picture each, far away and always at the height of the eye.
 */

import {
  type CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type Vector3,
} from "three";
import { drawn, type Pen } from "./surfaces";

const [WIDE, HIGH] = [2048, 512]; // dots
const HORIZON = 300; // from the upper edge of the picture
const METRES = 460; // the width of the picture
const AWAY = 210;

// Mostly the orange of old street lamps, some white, now and then a signal
const LAMPS = ["#ff9440", "#ffab5c", "#ff7d2e", "#ffc98f", "#cfe4f7", "#5fd0c8", "#ff4f40"];

/** A gantry crane: legs, a boom over the water, and the ropes that hold it. */
function crane(pen: Pen, x: number, size: number, raised: boolean) {
  const at = (dx: number, dy: number) => [x + dx * size, HORIZON - dy * size] as const;
  pen.beginPath();
  for (const leg of [-22, 22]) {
    pen.moveTo(...at(leg, 0));
    pen.lineTo(...at(leg * 0.72, 88));
  }
  pen.moveTo(...at(-20, 26));
  pen.lineTo(...at(20, 26));
  pen.moveTo(...at(-58, 62));
  pen.lineTo(...at(24, 62));
  pen.moveTo(...at(-12, 88));
  pen.lineTo(...at(0, 118));
  pen.lineTo(...at(14, 88));
  const tip = raised ? at(74, 146) : at(108, 62);
  pen.moveTo(...at(18, 62));
  pen.lineTo(...tip);
  pen.moveTo(...at(0, 118));
  pen.lineTo(...(raised ? at(48, 112) : at(76, 62)));
  pen.moveTo(...at(0, 118));
  pen.lineTo(...at(-54, 62));
  pen.stroke();
}
const CRANES = [
  [250, 0.72, false],
  [430, 0.8, true],
  [905, 0.62, false],
  [1420, 0.86, true],
  [1590, 0.8, false],
  [1865, 0.66, true],
] as const;

function atNight(): CanvasTexture {
  return drawn(WIDE, HIGH, (pen, random) => {
    // The light of a town on the clouds above it, and once more on the water
    const glow = pen.createLinearGradient(0, HORIZON - 150, 0, HORIZON + 90);
    glow.addColorStop(0, "rgba(214, 140, 92, 0)");
    glow.addColorStop(0.62, "rgba(214, 140, 92, 0.2)");
    glow.addColorStop(0.64, "rgba(150, 118, 100, 0.12)");
    glow.addColorStop(1, "rgba(120, 118, 120, 0)");
    pen.fillStyle = glow;
    pen.fillRect(0, HORIZON - 150, WIDE, 240);

    pen.strokeStyle = "#0a1015";
    pen.lineWidth = 3.4;
    for (const [x, size, raised] of CRANES) crane(pen, x, size, raised);

    pen.globalCompositeOperation = "lighter";
    const lamp = (x: number, y: number, color: string, size: number, light: number) => {
      // Out of focus, a lamp is a disc with a soft edge.
      const disc = pen.createRadialGradient(x, y, 0, x, y, size);
      disc.addColorStop(0, color);
      disc.addColorStop(0.62, color);
      disc.addColorStop(1, `${color}00`);
      pen.fillStyle = disc;
      pen.globalAlpha = light;
      pen.fillRect(x - size, y - size, size * 2, size * 2);
      // Its light on the water: a long streak, broken by the waves
      const long = 46 + size * 13 * (0.6 + random() * 0.8);
      for (let down = 6; down < long; down += 3 + random() * 5) {
        const width = size * (0.7 + (down / long) * 1.5) * (0.6 + random() * 0.8);
        pen.globalAlpha = light * 0.5 * (1 - down / long) ** 1.5 * (0.5 + random() * 0.5);
        pen.fillStyle = color;
        pen.fillRect(x - width / 2 + (random() - 0.5) * 3, HORIZON + down, width, 1.6);
      }
    };
    for (let i = 0; i < 120; i++) {
      const color = LAMPS[Math.floor(random() ** 1.7 * LAMPS.length)] as string;
      const height = 4 + random() ** 3 * 46;
      lamp(random() * WIDE, HORIZON - height, color, 2.4 + random() ** 2 * 6, 0.2 + random() * 0.5);
    }
    for (const [x, size, raised] of CRANES) {
      lamp(x, HORIZON - 122 * size, "#ff5a4a", 3.4, 0.75);
      if (!raised)
        for (const dx of [-40, 34, 70])
          lamp(x + dx * size, HORIZON - 60 * size, "#dfeaf5", 3.4, 0.6);
    }
  });
}

function byDay(): CanvasTexture {
  return drawn(WIDE, HIGH, (pen, random) => {
    const haze = pen.createLinearGradient(0, HORIZON - 34, 0, HORIZON);
    haze.addColorStop(0, "rgba(126, 140, 150, 0)");
    haze.addColorStop(1, "rgba(126, 140, 150, 0.3)");
    pen.fillStyle = haze;
    pen.fillRect(0, HORIZON - 34, WIDE, 34);
    // Low roofs and stacks, one behind the other
    for (let i = 0; i < 90; i++) {
      const [x, width, height] = [random() * WIDE, 20 + random() * 90, 5 + random() ** 2 * 26];
      pen.fillStyle = `rgba(104, 119, 130, ${0.16 + random() * 0.2})`;
      pen.fillRect(x, HORIZON - height, width, height);
    }
    pen.strokeStyle = "rgba(96, 111, 122, 0.62)";
    pen.lineWidth = 3;
    for (const [x, size, raised] of CRANES) crane(pen, x, size, raised);
    const water = pen.createLinearGradient(0, HORIZON, 0, HIGH);
    water.addColorStop(0, "rgba(150, 165, 174, 0.85)");
    water.addColorStop(1, "rgba(132, 147, 156, 0.95)");
    pen.fillStyle = water;
    pen.fillRect(0, HORIZON, WIDE, HIGH - HORIZON);
    for (let i = 0; i < 700; i++) {
      const down = random() ** 1.4 * (HIGH - HORIZON);
      pen.fillStyle = `rgba(255, 255, 255, ${0.05 + random() * 0.14})`;
      pen.fillRect(random() * WIDE, HORIZON + down, 10 + down * 0.5 * random(), 1 + down / 90);
    }
  });
}

export function buildShore() {
  const shore = new Group();
  const high = (METRES * HIGH) / WIDE;
  const paper = new PlaneGeometry(METRES, high).translate(0, (HORIZON / HIGH - 0.5) * high, 0);
  const [night, day] = [atNight(), byDay()].map((map) => {
    const picture = new MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    const mesh = new Mesh(paper, picture);
    mesh.renderOrder = -4;
    shore.add(mesh);
    return mesh;
  }) as [Mesh<PlaneGeometry, MeshBasicMaterial>, Mesh<PlaneGeometry, MeshBasicMaterial>];
  return {
    shore,
    /** 1: night. 0: day. */
    light(share: number) {
      night.material.opacity = share;
      day.material.opacity = 1 - share;
      night.visible = share > 0;
      day.visible = share < 1;
    },
    /** Opposite an eye that looks this way, wherever it is. */
    stand(eye: Vector3, side: number) {
      shore.position.set(eye.x - AWAY * Math.sin(side), eye.y, eye.z - AWAY * Math.cos(side));
      shore.rotation.y = side;
    },
  };
}
