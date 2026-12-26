/** What sets a container down: a yellow frame on four ropes. The crane itself is out of sight. */

import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { HEIGHT, LENGTH, WIDTH } from "./container";

const ROPE = 40; // metres, so that its upper end is always above the picture

export function buildHoist() {
  const box = (width: number, height: number, depth: number, x: number, y: number, z: number) =>
    new BoxGeometry(width, height, depth).translate(x, y, z);
  const yellow = new MeshStandardMaterial({ color: "#8f6a10", roughness: 0.55, metalness: 0.2 });
  const dark = new MeshStandardMaterial({ color: "#1c1f21", roughness: 0.6, metalness: 0.5 });

  const [end, side] = [LENGTH / 2 - 0.12, WIDTH / 2 - 0.12];
  const frame: BufferGeometry[] = [
    box(LENGTH, 0.18, 0.2, 0, 0.22, side),
    box(LENGTH, 0.18, 0.2, 0, 0.22, -side),
    box(0.22, 0.22, WIDTH, end, 0.22, 0),
    box(0.22, 0.22, WIDTH, -end, 0.22, 0),
    box(2.6, 0.34, 1.5, 0, 0.36, 0),
  ];
  // The four pins that lock into the corners of the container
  for (const x of [-end, end])
    for (const z of [-side, side]) frame.push(box(0.2, 0.3, 0.2, x, 0.08, z));

  const ropes: BufferGeometry[] = [box(1.5, 0.5, 0.9, 0, 0.74, 0)];
  for (const x of [-1.05, 1.05]) {
    for (const z of [-0.55, 0.55]) {
      ropes.push(new CylinderGeometry(0.025, 0.025, ROPE, 6).translate(x, ROPE / 2 + 0.4, z));
    }
  }

  const hoist = new Group();
  for (const [parts, material] of [
    [frame, yellow],
    [ropes, dark],
  ] as const) {
    const mesh = new Mesh(mergeGeometries(parts), material);
    mesh.castShadow = true;
    hoist.add(mesh);
    for (const part of parts) part.dispose();
  }

  return {
    hoist,
    /** Where the frame hangs when it holds a container whose floor is at this height. */
    holdAt: (floor: number) => {
      hoist.position.y = floor + HEIGHT;
    },
  };
}
