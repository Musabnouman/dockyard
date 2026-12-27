/**
 * The amber lamp on a container whose team needs somebody. It is the only thing in the yard that
 * calls: it flashes when the page opens, and after some seconds it only shines.
 */

import {
  AdditiveBlending,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PointLight,
  Sprite,
  SpriteMaterial,
} from "three";
import { HEIGHT, LENGTH, WIDTH } from "./container";
import { halo } from "./surfaces";

const AMBER = "#ffa726";
const MOST = 2; // lamps that really light their neighbours; the others only shine
const POWER = { night: 56, day: 12 };

export function buildBeacons() {
  const beacons = new Group();
  const foot = new CylinderGeometry(0.22, 0.24, 0.12, 20).translate(0, -0.23, 0);
  const glass = new CylinderGeometry(0.15, 0.19, 0.36, 20);
  const metal = new MeshStandardMaterial({ color: "#2b2e30", roughness: 0.6, metalness: 0.4 });
  const amber = new MeshBasicMaterial({ color: AMBER, toneMapped: false });
  const shine = new SpriteMaterial({
    ...{ map: halo(), color: AMBER, transparent: true, depthWrite: false },
    blending: AdditiveBlending,
  });
  // Always there, or every new team in need would make the graphics chip compile everything again.
  const lights = Array.from({ length: MOST }, () => new PointLight(AMBER, 0, 18, 1.5));
  beacons.add(...lights);
  let lamps: Group[] = [];
  let share = 1;
  let night = 1;

  function light() {
    const power = POWER.day + (POWER.night - POWER.day) * night;
    lights.forEach((one, i) => {
      one.intensity = i < lamps.length ? power * share : 0;
    });
    amber.color.set(AMBER).multiplyScalar(0.55 + 0.45 * share);
    shine.opacity = (0.3 + 0.7 * night) * share;
  }

  return {
    beacons,
    /** One lamp on the long wall of each of these containers, next to its upper right corner. */
    put(homes: { x: number; y: number; z: number }[]) {
      beacons.remove(...lamps);
      lamps = homes.map(({ x, y, z }, i) => {
        const lamp = new Group();
        const [halo, below] = [new Sprite(shine), new Sprite(shine)];
        halo.scale.setScalar(4);
        below.scale.set(2, 4, 1);
        lamp.position.set(x + LENGTH / 2 - 0.46, y + HEIGHT - 0.3, z + WIDTH / 2 + 0.26);
        below.position.y = -2 * lamp.position.y; // in the wet ground
        lamp.add(new Mesh(foot, metal), new Mesh(glass, amber), halo, below);
        lights[i]?.position.copy(lamp.position).add({ x: 0.2, y: 0.1, z: 1.1 });
        return lamp;
      });
      if (lamps.length > 0) beacons.add(...lamps);
      light();
    },
    /** 1: its full light. Less while it flashes. */
    flash(to: number) {
      share = to;
      light();
    },
    /** 1: night. 0: day. */
    dim(to: number) {
      night = to;
      light();
    },
  };
}
