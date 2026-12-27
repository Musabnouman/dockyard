/** Surfaces drawn by code, so no picture has to be downloaded. */

import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";

export type Pen = CanvasRenderingContext2D;

export function drawn(
  width: number,
  height: number,
  draw: (pen: Pen, random: () => number) => void,
) {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [width, height];
  draw(canvas.getContext("2d") as Pen, dice(7));
  return new CanvasTexture(canvas);
}

/** The same "random" numbers on every visit, so the yard always looks the same. */
function dice(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Years at sea: stains, runs of rust below the roof, scratches, dirt near the floor. */
export function wear(): CanvasTexture {
  const texture = drawn(1024, 448, (pen, random) => {
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, 1024, 448);
    for (let i = 0; i < 70; i++) {
      const [x, y, size] = [random() * 1024, random() * 448, 40 + random() * 150];
      const stain = pen.createRadialGradient(x, y, 0, x, y, size);
      stain.addColorStop(0, `rgba(52, 44, 38, ${0.05 + random() * 0.07})`);
      stain.addColorStop(1, "rgba(52, 44, 38, 0)");
      pen.fillStyle = stain;
      pen.fillRect(x - size, y - size, size * 2, size * 2);
    }
    for (let i = 0; i < 120; i++) {
      const [x, length] = [random() * 1024, 50 + random() * 280];
      const run = pen.createLinearGradient(0, 0, 0, length);
      run.addColorStop(0, `rgba(66, 38, 20, ${0.1 + random() * 0.22})`);
      run.addColorStop(1, "rgba(66, 38, 20, 0)");
      pen.fillStyle = run;
      pen.fillRect(x, 0, 1 + random() * 7, length);
    }
    for (let i = 0; i < 90; i++) {
      const [x, y, length] = [random() * 1024, random() * 448, 8 + random() * 60];
      pen.strokeStyle = random() > 0.5 ? "rgba(255, 255, 255, 0.5)" : "rgba(40, 32, 28, 0.28)";
      pen.lineWidth = 0.5 + random() * 1.1;
      pen.beginPath();
      pen.moveTo(x, y);
      pen.lineTo(x + length, y + (random() - 0.5) * length * 0.4);
      pen.stroke();
    }
    const splash = pen.createLinearGradient(0, 330, 0, 448);
    splash.addColorStop(0, "rgba(38, 32, 28, 0)");
    splash.addColorStop(1, "rgba(38, 32, 28, 0.36)");
    pen.fillStyle = splash;
    pen.fillRect(0, 330, 1024, 118);
  });
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** So many metres of asphalt after rain. Dark patches are wet, and shine. */
export function asphalt(wide: number, deep: number): CanvasTexture {
  const texture = drawn(512, 512, (pen, random) => {
    pen.fillStyle = "#d2d2d2";
    pen.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 46; i++) {
      const [x, y, size] = [random() * 512, random() * 512, 30 + random() * 110];
      // Drawn nine times, so that the edges of neighbouring tiles match.
      for (const dx of [-512, 0, 512]) {
        for (const dy of [-512, 0, 512]) {
          const patch = pen.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, size);
          patch.addColorStop(0, `rgba(70, 70, 70, ${0.05 + (i % 5) * 0.03})`);
          patch.addColorStop(1, "rgba(70, 70, 70, 0)");
          pen.fillStyle = patch;
          pen.fillRect(x + dx - size, y + dy - size, size * 2, size * 2);
        }
      }
    }
    const pixels = pen.getImageData(0, 0, 512, 512);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const grain = (random() - 0.5) * 36;
      for (const c of [0, 1, 2]) pixels.data[i + c] = (pixels.data[i + c] as number) + grain;
    }
    pen.putImageData(pixels, 0, 0);
  });
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(wide / 14, deep / 14);
  texture.anisotropy = 8;
  return texture;
}

/** What an eye sees around a lamp in humid air. */
export function halo(): CanvasTexture {
  return drawn(128, 128, (pen) => {
    const light = pen.createRadialGradient(64, 64, 0, 64, 64, 64);
    light.addColorStop(0, "rgba(255, 255, 255, 1)");
    light.addColorStop(0.07, "rgba(255, 255, 255, 0.8)");
    light.addColorStop(0.2, "rgba(255, 255, 255, 0.34)");
    light.addColorStop(0.46, "rgba(255, 255, 255, 0.1)");
    light.addColorStop(1, "rgba(255, 255, 255, 0)");
    pen.fillStyle = light;
    pen.fillRect(0, 0, 128, 128);
  });
}

/** The soft dark edge where a heavy box meets the ground. */
export function underBox(): CanvasTexture {
  return drawn(256, 140, (pen) => {
    pen.fillStyle = "#000";
    pen.fillRect(0, 0, 256, 140);
    pen.filter = "blur(11px)";
    pen.fillStyle = "#e4e4e4";
    pen.fillRect(30, 28, 196, 84);
  });
}
