/** The yard in 3D: one container per team, at night under floodlights or by day. */

import { animate } from "motion";
import {
  AmbientLight,
  Box3,
  BoxGeometry,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  SpotLight,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { chip } from "../gl";
import { buildBeacons } from "./beacon";
import {
  bareSteel,
  HEIGHT,
  LENGTH,
  lettering,
  letteringWall,
  paintedSteel,
  WIDTH,
} from "./container";
import { buildHoist } from "./hoist";
import { buildShore } from "./shore";
import { asphalt, underBox, wear } from "./surfaces";

export type Cargo = { id: string; name: string; color: string; ink: string; dark?: boolean };
/** How much room the page needs around the stacks, in pixels. */
export type Margins = { left: number; right: number; top: number; bottom: number };
export type Place = { stack: number; level: number; row?: number };
/** Everything a page wants from the yard. */
export type View = {
  cargo: Cargo[];
  places?: Place[];
  margins?: Margins;
  /** Stand close to this one and leave the others in the dark. */
  only?: string | null;
  /** These get a warning lamp. */
  needy?: string[];
  side?: number;
  up?: number;
  /** How long the camera may take to get there. */
  seconds?: number;
};

const STANDING = { side: 0.42, up: 0.012 }; // from where the eye looks, in radians
const GAP = 1; // between two stacks
const DARK = 0.16; // how much light is left on a container that stands in the dark
const MOST_DOTS = 1.3e6; // a small graphics chip keeps up with this many
const LENS = 32; // degrees across the shorter side of the picture: about what an eye takes in at once
const QUAY = { behind: 15, before: 125, wide: 280 }; // metres of ground around the containers
const LIGHT = {
  night: {
    ...{ air: 0.62, sky: 0.34, key: 0.45, rim: 3.4, flood: 2700, paint: 0.34, shore: 1 },
    ...{ ground: "#3a3a3a", fog: "#0e151b" },
  },
  day: {
    ...{ air: 2.6, sky: 1.5, key: 3.1, rim: 0.3, flood: 0, paint: 0.9, shore: 0 },
    ...{ ground: "#d9dad7", fog: "#c3cbd0" },
  },
};
const LAMPS = ["air", "sky", "key", "rim", "flood", "paint", "shore"] as const;

/**
 * Which stack and which level: as few stacks as fit the shape of the picture, higher to the right,
 * because the page has its title on the left.
 */
export function slots(count: number, shape: number): Place[] {
  let stacks = 1;
  const wide = (n: number) => (n * (LENGTH + GAP)) / (Math.ceil(count / n) * HEIGHT + 3);
  while (stacks < count && (wide(stacks) < shape || Math.ceil(count / stacks) > 4)) stacks++;
  const places = [];
  for (let i = 0; i < count; i++) {
    const level = Math.floor(i / stacks);
    places.push({ stack: level === 0 ? i : stacks - 1 - (i % stacks), level });
  }
  return places;
}

export function createYard(
  canvas: HTMLCanvasElement,
  { night = true, still = false }: { night?: boolean; still?: boolean } = {},
) {
  const context = chip(canvas, { antialias: true });
  if (!context) throw new Error("This computer has no graphics chip.");
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.debug.checkShaderErrors = import.meta.env.DEV; // asking holds up the page
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // the lamps stand still: new shadows only when a container moves
  const sharpest = Math.min(window.devicePixelRatio, 1.75);

  const scene = new Scene();
  const camera = new PerspectiveCamera(LENS, 1, 0.5, 900);
  const fog = new Fog("#000000");
  scene.fog = fog;

  // Lights
  const air = new AmbientLight("#ffffff"); // from everywhere, as on a hazy day
  const sky = new HemisphereLight("#a9c2d8", "#26282a");
  const key = new DirectionalLight("#fff3e2");
  key.position.set(-14, 24, 22);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.05;
  key.shadow.radius = 5;
  const rim = new DirectionalLight("#a8ccf5");
  rim.position.set(18, 4.5, -20);
  const flood = new SpotLight("#ffeed6", 0, 80, 0.52, 1, 1.7);
  flood.position.set(13, 19, 17);
  scene.add(air, sky, key, key.target, rim, flood, flood.target);

  // The quay: wet ground up to a stone edge, then the water with the harbour behind it
  const { shore, light: lightShore, stand: placeShore } = buildShore();
  scene.add(shore);
  const wet = asphalt(QUAY.wide, QUAY.behind + QUAY.before);
  const ground = new Mesh(
    new PlaneGeometry(QUAY.wide, QUAY.behind + QUAY.before)
      .rotateX(-Math.PI / 2)
      .translate(0, 0, (QUAY.before - QUAY.behind) / 2),
    new MeshPhysicalMaterial({
      map: wet,
      roughnessMap: wet,
      roughness: 0.92,
      specularIntensity: 0.32, // otherwise the light from behind turns the whole ground blue
      transparent: true, // drawn first: what it mirrors lies below it
      depthWrite: false,
    }),
  );
  ground.receiveShadow = true;
  ground.renderOrder = -2;
  const stone = new MeshStandardMaterial({ color: "#8f8c85", roughness: 0.9 });
  const edge = new Mesh(
    new BoxGeometry(QUAY.wide, 0.34, 0.8).translate(0, 0.17, -QUAY.behind),
    stone,
  );
  scene.add(ground, edge);
  const paint = new MeshBasicMaterial({ color: "#ffffff", transparent: true });
  const bays = new Group();
  scene.add(bays);
  const soft = underBox();
  const shade = [1, 0.55].map(
    (opacity) =>
      new MeshBasicMaterial({
        color: "#000000",
        transparent: true,
        opacity,
        alphaMap: soft,
        depthWrite: false,
      }),
  );

  // What all containers share
  const painted = paintedSteel();
  const bare = bareSteel();
  const wall = letteringWall();
  const worn = wear();
  const metal = new MeshStandardMaterial({ color: "#5b6165", roughness: 0.5, metalness: 0.5 });
  const metalInWater = mirrored(metal);
  const yard = new Group();
  const water = new Group(); // the yard once more, upside down
  water.scale.y = -1;
  scene.add(yard, water);

  const { hoist, holdAt } = buildHoist();
  const { beacons, put: putBeacons, flash, dim: dimBeacons } = buildBeacons();
  scene.add(hoist, beacons);

  type Placed = ReturnType<typeof build> & { cargo: Cargo; home: Vector3; share: number };
  let placed: Placed[] = [];
  const leaving: Placed[] = []; // freed after the next picture, so the new ones can use the same programs
  let margins: Margins = { left: 0, right: 0, top: 0, bottom: 0 };
  let hanging: string | null = null; // the container on the ropes
  let marked: string | null = null; // the container under the pointer
  let stacks = 1;

  function build({ name, color, ink }: Cargo) {
    const group = new Group();
    const steel = new MeshStandardMaterial({
      color,
      map: worn,
      roughness: 0.5,
      vertexColors: true,
    });
    const words = lettering(name, ink);
    const paintWork = new MeshStandardMaterial({
      map: words,
      transparent: true,
      roughness: 0.6,
      vertexColors: true,
    });
    paintWork.polygonOffset = true;
    paintWork.polygonOffsetFactor = -2;
    const [body, corners, label] = [
      new Mesh(painted, steel),
      new Mesh(bare, metal),
      new Mesh(wall, paintWork),
    ];
    body.castShadow = body.receiveShadow = corners.castShadow = label.receiveShadow = true;
    group.add(body, corners, label);
    const [steelInWater, paintInWater] = [mirrored(steel), mirrored(paintWork)];
    const image = new Group();
    image.add(
      new Mesh(painted, steelInWater),
      new Mesh(bare, metalInWater),
      new Mesh(wall, paintInWater),
    );
    return {
      group,
      image,
      words,
      /** 1: in full light. Less: standing in the dark. */
      light(share: number) {
        for (const one of [steel, steelInWater]) one.color.set(color).multiplyScalar(share);
        for (const one of [paintWork, paintInWater]) {
          one.opacity = Math.min(1, Math.max(0, (share - DARK) / (1 - DARK)));
        }
      },
      free() {
        for (const one of [steel, paintWork, words, steelInWater, paintInWater]) one.dispose();
      },
    };
  }

  function setCargo(cargo: Cargo[], given?: Place[]) {
    for (const old of placed) {
      yard.remove(old.group);
      water.remove(old.image);
      leaving.push(old);
    }
    const { width, height } = area();
    const places = given ?? slots(cargo.length, width / height);
    stacks = Math.max(1, ...places.map(({ stack }) => stack + 1));
    placed = cargo.map((one, i) => {
      const { stack, level, row = 0 } = places[i] as Place;
      const x = (stack - (stacks - 1) / 2) * (LENGTH + GAP);
      const home = new Vector3(x, level * HEIGHT, -row * (WIDTH + 1.6));
      const built = build(one);
      built.group.position.copy(home);
      built.image.position.copy(home);
      yard.add(built.group);
      water.add(built.image);
      return { ...built, cargo: one, home, share: 1 };
    });
    markBays();
    frame();
  }

  /** White lines around every stack, and around one free place at each end. */
  function markBays() {
    bays.clear();
    const line = (width: number, depth: number, x: number, z: number) => {
      const stripe = new Mesh(new PlaneGeometry(width, depth).rotateX(-Math.PI / 2), paint);
      stripe.position.set(x, 0.012, z);
      bays.add(stripe);
    };
    for (const { home, cargo } of placed) {
      if (home.y > 0) continue;
      const soft = cargo.id === hanging;
      const dark = new Mesh(
        new PlaneGeometry(LENGTH + 2, WIDTH + 2).rotateX(-Math.PI / 2),
        shade[soft ? 1 : 0],
      );
      dark.position.set(home.x, 0.008, home.z);
      bays.add(dark);
    }
    const [length, depth] = [LENGTH + 0.7, WIDTH + 0.7];
    for (let stack = -1; stack <= stacks; stack++) {
      const x = (stack - (stacks - 1) / 2) * (LENGTH + GAP);
      for (const side of [-1, 1]) {
        line(length, 0.1, x, (side * depth) / 2);
        line(0.1, depth, x + (side * length) / 2, 0);
      }
    }
  }

  const area = () => ({
    width: Math.max(1, canvas.clientWidth - margins.left - margins.right),
    height: Math.max(1, canvas.clientHeight - margins.top - margins.bottom),
  });

  // The camera, and the floodlight that follows what it looks at
  const angle = { ...STANDING };
  let only: string | null = null; // the container the camera looks at; otherwise all of them
  const look = { side: 0, up: 0 }; // follows the pointer a little
  const looking = { side: 0, up: 0 }; // where the pointer wants it
  const view = {
    ...{ x: 0, y: 0, z: 0, distance: 60, side: angle.side, up: angle.up, right: 0, down: 0 },
    ...{ lampX: 0, lampY: 19, lampZ: 17, spotX: 0, spotY: 0, cone: 0.5, farther: 1 },
  };
  let flight: { stop(): void } | null = null;

  function aim() {
    const [side, up] = [view.side + look.side, view.up + look.up];
    camera.position.set(
      view.x + view.distance * Math.sin(side) * Math.cos(up),
      view.y + view.distance * Math.sin(up),
      view.z + view.distance * Math.cos(side) * Math.cos(up),
    );
    camera.lookAt(view.x, view.y, view.z);
    camera.updateMatrixWorld();
    placeShore(camera.position, view.side);
    fog.near = Math.max(24, view.distance * 0.62); // it begins in front of the containers, never on them
    fog.far = fog.near * 5;
  }

  /** Find the place from which the stacks fill the free part of the picture, then go there. */
  function frame(seconds = 0) {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (width === 0 || height === 0) return;
    flight?.stop();
    const dots = Math.min(sharpest, Math.sqrt(MOST_DOTS / (width * height)));
    if (canvas.width !== Math.floor(width * dots) || canvas.height !== Math.floor(height * dots)) {
      renderer.setPixelRatio(dots);
      renderer.setSize(width, height, false);
    }
    renderer.shadowMap.needsUpdate = true;
    camera.aspect = width / height;
    const half = Math.tan((LENS * Math.PI) / 360) / Math.min(1, camera.aspect);
    camera.fov = (Math.atan(half) * 360) / Math.PI;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    const from = { ...view };
    const pointer = { ...look };

    const space = new Box3();
    for (const { cargo, home } of placed) {
      if (only && cargo.id !== only) continue;
      const half = new Vector3(LENGTH / 2, 0, WIDTH / 2);
      space.expandByPoint(home.clone().sub(half));
      space.expandByPoint(
        home
          .clone()
          .add(half)
          .setY(home.y + HEIGHT),
      );
    }
    if (space.isEmpty()) space.set(new Vector3(-4, 0, -1.5), new Vector3(4, 4, 1.5));
    const [middle, size] = [space.getCenter(new Vector3()), space.getSize(new Vector3())];
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(
      (i) =>
        new Vector3(
          i & 1 ? space.max.x : space.min.x,
          i & 2 ? space.max.y : space.min.y,
          i & 4 ? space.max.z : space.min.z,
        ),
    );
    const free = area();
    Object.assign(look, { side: 0, up: 0 });
    Object.assign(view, { x: middle.x, y: middle.y, z: middle.z, distance: 90 }, angle);
    let seen = new Box3();
    for (let i = 0; i < 14; i++) {
      aim();
      seen = new Box3().setFromPoints(corners.map((corner) => corner.clone().project(camera)));
      const { x, y } = seen.getSize(new Vector3());
      view.distance *= Math.max((x * width) / 2 / free.width, (y * height) / 2 / free.height);
    }
    aim();
    const center = seen.getCenter(new Vector3());
    view.right = ((center.x + 1) / 2) * width - (margins.left + free.width / 2);
    view.down = ((1 - center.y) / 2) * height - (margins.top + free.height / 2);

    const reach = size.length() / 2 + 12;
    Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
    key.shadow.camera.far = 80;
    key.shadow.camera.updateProjectionMatrix();

    const lamp = new Vector3(middle.x + 4 + size.x * 0.22, 15 + size.x * 0.16, 12 + size.x * 0.24);
    const spot = new Vector3(middle.x, middle.y * 0.8, 0);
    Object.assign(view, {
      lampX: lamp.x,
      lampY: lamp.y,
      lampZ: lamp.z,
      spotX: spot.x,
      spotY: spot.y,
    });
    // All of them, or only the one that the page is about
    view.cone = Math.atan((size.x * 0.7 + (only ? 1.5 : 7)) / lamp.distanceTo(spot));
    view.farther = lamp.distanceTo(spot) / 27; // as bright on a large yard as on a small one

    const to = { ...view };
    Object.assign(look, pointer);
    const shares = placed.map(({ cargo, share }) => {
      const dark = cargo.dark || (only && cargo.id !== only);
      return [share, dark ? DARK : cargo.id === marked ? 1.25 : 1] as const;
    });
    const go = (t: number) => {
      for (const name of Object.keys(view) as (keyof typeof view)[]) {
        view[name] = from[name] + (to[name] - from[name]) * t;
      }
      placed.forEach((one, i) => {
        const [before, after] = shares[i] as readonly [number, number];
        one.share = before + (after - before) * t;
        one.light(one.share);
      });
      camera.setViewOffset(width, height, view.right, view.down, width, height);
      shine();
      draw();
    };
    if (still || seconds === 0) go(1);
    else flight = animate(0, 1, { duration: seconds, ease: [0.5, 0, 0.12, 1], onUpdate: go });
  }

  // Light
  const now = { ...(night ? LIGHT.night : LIGHT.day) };
  const groundColor = new Color(now.ground);
  fog.color.set(now.fog);
  function shine() {
    air.intensity = now.air;
    sky.intensity = now.sky;
    key.intensity = now.key;
    rim.intensity = now.rim;
    flood.intensity = now.flood * view.farther ** 1.7;
    flood.angle = view.cone;
    flood.position.set(view.lampX, view.lampY, view.lampZ);
    flood.target.position.set(view.spotX, view.spotY, 0);
    paint.opacity = now.paint;
    lightShore(now.shore);
    dimBeacons(now.shore);
    (ground.material as MeshStandardMaterial).color.copy(groundColor);
  }
  shine();

  function setNight(value: boolean, seconds = 0.7) {
    const [from, to] = [{ ...now }, value ? LIGHT.night : LIGHT.day];
    const [dark, light] = [groundColor.clone(), new Color(to.ground)];
    const [mist, clear] = [fog.color.clone(), new Color(to.fog)];
    animate(0, 1, {
      duration: still ? 0 : seconds,
      ease: "easeInOut",
      onUpdate(t) {
        for (const lamp of LAMPS) now[lamp] = from[lamp] + (to[lamp] - from[lamp]) * t;
        groundColor.lerpColors(dark, light, t);
        fog.color.lerpColors(mist, clear, t);
        shine();
        draw();
      },
    });
  }

  // Drawing: at most once per screen refresh, and only when something has changed. Before the
  // first picture the graphics chip compiles its programs in the background. That takes a second
  // or two, in which the page would otherwise stand still.
  let compiled: Promise<unknown> | null = null;
  let waiting = 0;
  let turned = 0; // the moment of the last picture in which the head has turned
  let tellDrawn = () => {};
  async function draw() {
    compiled ??= renderer.compileAsync(scene, camera);
    await compiled;
    waiting ||= requestAnimationFrame((now) => {
      waiting = 0;
      // The head turns after the pointer, softly, and on every computer in the same time.
      const share = 1 - Math.exp(-(turned ? now - turned : 16) / 110);
      for (const way of ["side", "up"] as const) look[way] += (looking[way] - look[way]) * share;
      const turning = Math.abs(looking.side - look.side) + Math.abs(looking.up - look.up) > 0.0004;
      turned = turning ? now : 0;
      aim();
      renderer.render(scene, camera);
      tellDrawn();
      for (const old of leaving.splice(0)) old.free();
      if (turning) draw();
    });
  }

  // Which container is under the pointer?
  const ray = new Raycaster();
  function at(x: number, y: number): Cargo | null {
    const box = canvas.getBoundingClientRect();
    const spot = new Vector2(
      ((x - box.left) / box.width) * 2 - 1,
      1 - ((y - box.top) / box.height) * 2,
    );
    ray.setFromCamera(spot, camera);
    const [hit] = ray.intersectObjects(yard.children, true);
    return placed.find(({ group }) => group === hit?.object.parent)?.cargo ?? null;
  }

  /** Hang one container on the ropes, this many metres above its place, and `drift` metres aside. */
  function hang(id: string, height: number, drift = 0) {
    const one = placed.find(({ cargo }) => cargo.id === id);
    if (!one) return;
    const before = hanging;
    hanging = height > 0 ? id : null;
    for (const part of [one.group, one.image]) {
      part.position.set(one.home.x + drift, one.home.y + height, one.home.z);
    }
    hoist.position.set(one.home.x + drift, 0, one.home.z);
    holdAt(one.home.y + height);
    hoist.visible = hanging !== null;
    renderer.shadowMap.needsUpdate = true;
    if (before !== hanging) markBays();
    draw();
  }

  let crane: { stop(): void } | null = null;
  const lower = (from: number, to: number, seconds: number, onUpdate: (h: number) => void) =>
    new Promise<void>((done) => {
      crane?.stop();
      crane = animate(from, to, {
        duration: seconds,
        ease: [0.3, 0, 0.12, 1],
        onUpdate,
        onComplete: done,
      });
    });

  /** The crane brings a container, sets it down once, and leaves. */
  async function setDown(id: string) {
    if (still) return hang(id, 0);
    hang(id, 9);
    await lower(9, 0.001, 1.2, (height) => hang(id, height));
    const { x, y, z } = placed.find(({ cargo }) => cargo.id === id)?.home ?? new Vector3();
    hang(id, 0);
    hoist.visible = true;
    await lower(0, 12, 1, (height) => {
      hoist.position.set(x, 0, z);
      holdAt(y + height);
      draw();
    });
    hoist.visible = false;
    draw();
  }

  /** The crane brings a container and holds it above its place. It swings a little until it rests. */
  async function bring(id: string, height: number) {
    if (still) return hang(id, height);
    hang(id, height + 6);
    await lower(height + 6, height, 1.5, (now) => hang(id, now, (now - height) * 0.03));
    await lower(0, 1, 3.3, (t) => hang(id, height, 0.09 * Math.sin(t * 11) * (1 - t) ** 2));
  }

  /** The lamps flash for some seconds. After that they only shine. */
  let flashing: { stop(): void } | null = null;
  let calling = "";
  function call(needy: string[]) {
    const homes = placed.filter(({ cargo }) => needy.includes(cargo.id)).map(({ home }) => home);
    putBeacons(homes);
    if (needy.join() === calling) return;
    calling = needy.join();
    flashing?.stop();
    flash(1);
    if (still || homes.length === 0) return;
    flashing = animate(0, 1, {
      duration: 4.4,
      ease: "linear",
      onUpdate(t) {
        const turn = Math.max(0, Math.cos(t * 5 * 2 * Math.PI)) ** 2; // five times round
        const calm = Math.max(0, (t - 0.8) / 0.2);
        flash(turn + (1 - turn) * Math.max(0.12, calm));
        draw();
      },
    });
  }

  const same = (a: Cargo[], b: Cargo[]) =>
    a.length === b.length &&
    a.every(
      (one, i) => one.id === b[i]?.id && one.name === b[i]?.name && one.color === b[i]?.color,
    );

  /** Show a page's part of the yard. The same containers as before? Then the camera flies there. */
  function show(next: View) {
    const known = same(
      next.cargo,
      placed.map(({ cargo }) => cargo),
    );
    margins = next.margins ?? margins;
    only = next.only ?? null;
    Object.assign(angle, { side: next.side ?? STANDING.side, up: next.up ?? STANDING.up });
    crane?.stop();
    marked = hanging = null;
    hoist.visible = false;
    if (known) {
      for (const { cargo } of placed) hang(cargo.id, 0);
      frame(next.seconds);
    } else setCargo(next.cargo, next.places);
    call(next.needy ?? []);
  }

  /** A little more light on the container under the pointer. */
  function mark(id: string | null) {
    if (id === marked) return;
    marked = id;
    for (const one of placed) {
      if (one.cargo.dark || (only && one.cargo.id !== only)) continue;
      one.share = one.cargo.id === id ? 1.25 : 1;
      one.light(one.share);
    }
    draw();
  }

  return {
    show,
    setNight,
    hang,
    setDown,
    bring,
    mark,
    at,
    /** Resolves with the next picture. */
    drawn: () =>
      new Promise<void>((done) => {
        tellDrawn = done;
        draw();
      }),
    /** The pointer looks around the yard: -1 is the left or upper edge, 1 the right or lower. */
    lookAround(x: number, y: number) {
      Object.assign(looking, still ? { side: 0, up: 0 } : { side: x * -0.07, up: y * 0.025 });
      draw();
    },
    dispose() {
      flight?.stop();
      flashing?.stop();
      crane?.stop();
      cancelAnimationFrame(waiting);
      for (const one of [...placed, ...leaving]) one.free();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

/** How something looks in the wet ground: weaker the further it is from the ground. */
function mirrored<Kind extends Material>(material: Kind): Kind {
  const copy = material.clone();
  copy.transparent = true;
  copy.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vDepth;")
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvDepth = -(modelMatrix * vec4(transformed, 1.0)).y;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vDepth;")
      .replace(
        "#include <opaque_fragment>",
        "diffuseColor.a *= 0.55 * exp(-0.3 * vDepth);\n#include <opaque_fragment>",
      );
  };
  return copy;
}
