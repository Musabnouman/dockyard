/**
 * Makes flags fly: redraws them as moving cloth, on a canvas over the flat ones.
 *
 * The wind rises when flags appear and drops again within five seconds, because movement that
 * never stops disturbs people who are trying to read. Stirring the flags with the mouse brings
 * it back. If anything here is not supported, the flat flags simply stay visible.
 */

import { COLOURS, FLAGS } from "./flags";

const CALM = 0.3; // cloth at rest still has soft folds
const COLUMNS = 24; // pieces per flag: enough to look like cloth instead of cardboard
const ROWS = 6;

// Runs on the graphics card for every corner of every piece of cloth: where is it right now?
const MOVE = `#version 300 es
in vec2 spot;                 // place on the flag, from 0,0 (top, at the rope) to 1,1
uniform vec2 area;            // size of the canvas
uniform vec4 boxes[8];        // left, top, width and height of each flat flag
uniform float time, strength;
uniform bool hanging;         // tied along the top edge instead of the side
out vec3 cloth;
out float light;
void main() {
  vec4 box = boxes[gl_InstanceID];
  float loose = hanging ? spot.y : spot.x;  // the edge at the rope cannot move
  // Counted in flag widths across the whole line, so one gust travels from flag to flag.
  float phase = (box.x / box.z + spot.x) * 4.2 + box.y / box.w * 1.1 + spot.y * 1.3 - time;
  float wave = sin(phase) + 0.4 * sin(phase * 1.9 + 1.0);
  float slope = cos(phase) + 0.76 * cos(phase * 1.9 + 1.0);
  vec2 push = hanging ? vec2(0.05 * wave, 0.045 * wave) : vec2(-0.03 * wave * wave, 0.11 * wave);
  vec2 place = box.xy + (spot + push * loose * strength) * box.zw;
  gl_Position = vec4(place / area * vec2(2, -2) + vec2(-1, 1), 0, 1);
  cloth = vec3(spot, gl_InstanceID);
  light = loose * strength * slope;         // folds facing the light are brighter
}`;

// Runs for every pixel: the flag's colour, lighter or darker depending on the fold.
const PAINT = `#version 300 es
precision mediump float;
precision mediump sampler2DArray;
uniform sampler2DArray flags;
in vec3 cloth;
in float light;
out vec4 colour;
void main() {
  vec4 dye = texture(flags, cloth);
  vec3 shaded = dye.rgb * (1.0 + 0.30 * min(light, 0.0));
  colour = vec4(shaded + 0.10 * max(light, 0.0) * dye.a, dye.a);
}`;

/** Starts the wind for the flags inside this element. Returns a function that ends it. */
export function raiseWind(hoist: HTMLElement, characters: string[], hanging: boolean) {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2");
  const program = gl && buildProgram(gl);
  if (!gl || !program) return () => {};
  const setting = (name: string) => gl.getUniformLocation(program, name);
  const [time, strength] = [setting("time"), setting("strength")];
  const corners = sendCloth(gl, program);
  gl.uniform1i(setting("hanging"), Number(hanging));
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  hoist.append(canvas);

  let [clock, wind, gust] = [0, 0, 1]; // starts flat, so nobody sees the change to cloth
  let [lastFrame, request] = [0, 0];

  /** Put the canvas exactly over the flat flags, at the sharpness of this screen. */
  const measure = () => {
    const area = canvas.getBoundingClientRect();
    canvas.width = area.width * devicePixelRatio;
    canvas.height = area.height * devicePixelRatio;
    gl.viewport(0, 0, canvas.width, canvas.height);
    const boxes = [...hoist.querySelectorAll(".flag")].map((flag) => flag.getBoundingClientRect());
    gl.uniform2f(setting("area"), area.width, area.height);
    gl.uniform4fv(
      setting("boxes"),
      boxes.flatMap((box) => [box.x - area.x, box.y - area.y, box.width, box.height]),
    );
    sendFlags(gl, characters, boxes[0]?.width ?? 1);
  };

  const draw = (now: number) => {
    const seconds = (now - lastFrame) / 1000;
    lastFrame = now;
    gust = Math.max(CALM, gust - seconds * 0.3);
    wind += (gust - wind) * Math.min(1, seconds * 3);
    const speed = (gust - CALM) / (1 - CALM); // slows down as the gust passes, never stops dead
    clock += Math.min(seconds, 0.05) * 7 * speed; // no leap after a slow moment
    gl.uniform1f(time, clock);
    gl.uniform1f(strength, wind);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, corners, characters.length);
    hoist.dataset.flying = ""; // hides the flat flags (styles.css)
    const settled = gust === CALM && Math.abs(wind - CALM) < 0.004;
    request = settled ? 0 : requestAnimationFrame(draw);
  };

  const blow = () => {
    if (request) return;
    lastFrame = performance.now();
    request = requestAnimationFrame(draw);
  };

  const stir = ({ movementX, movementY }: PointerEvent) => {
    gust = Math.min(1, gust + (Math.abs(movementX) + Math.abs(movementY)) * 0.006);
    blow();
  };

  const sizes = new ResizeObserver(([flags]) => {
    if (!flags?.contentRect.width) return; // the page is being taken down
    measure();
    blow();
  });
  // By now the flags have arrived at the rope, and the wind can catch them.
  const arrival = setTimeout(() => sizes.observe(hoist), 650);
  hoist.addEventListener("pointermove", stir);

  const end = () => {
    clearTimeout(arrival);
    cancelAnimationFrame(request);
    sizes.disconnect();
    hoist.removeEventListener("pointermove", stir);
    canvas.removeEventListener("webglcontextlost", end);
    delete hoist.dataset.flying;
    canvas.remove();
    // A browser keeps only a few of these alive. Give this one back now, not some time later.
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
  canvas.addEventListener("webglcontextlost", end);
  return end;
}

function buildProgram(gl: WebGL2RenderingContext) {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, MOVE],
    [gl.FRAGMENT_SHADER, PAINT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  // biome-ignore lint/correctness/useHookAtTopLevel: part of WebGL, only its name looks like a React hook
  gl.useProgram(program);
  return program;
}

/** One flag cut into small rectangles, each made of two triangles. */
function sendCloth(gl: WebGL2RenderingContext, program: WebGLProgram) {
  const spots: number[] = [];
  for (let column = 0; column < COLUMNS; column++) {
    for (let row = 0; row < ROWS; row++) {
      const [left, right] = [column / COLUMNS, (column + 1) / COLUMNS];
      const [top, bottom] = [row / ROWS, (row + 1) / ROWS];
      spots.push(left, top, right, top, left, bottom, right, top, right, bottom, left, bottom);
    }
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(spots), gl.STATIC_DRAW);
  const spot = gl.getAttribLocation(program, "spot");
  gl.enableVertexAttribArray(spot);
  gl.vertexAttribPointer(spot, 2, gl.FLOAT, false, 0, 0);
  return spots.length / 2;
}

/** Paint each flag once from the same shapes as the flat ones, and hand it to the graphics card. */
function sendFlags(gl: WebGL2RenderingContext, characters: string[], flagWidth: number) {
  const scale = (flagWidth * devicePixelRatio) / 240;
  const [width, height] = [Math.ceil(240 * scale), Math.ceil(180 * scale)];
  gl.deleteTexture(gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY)); // the flags of the old size
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, width, height, characters.length);
  for (const setting of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) {
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, setting, gl.CLAMP_TO_EDGE);
  }
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR); // smooth edges
  characters.forEach((character, layer) => {
    const paper = new OffscreenCanvas(width, height);
    const pen = paper.getContext("2d");
    const shapes = FLAGS[character];
    if (!pen || !shapes?.[0]) return;
    pen.scale(scale, scale);
    for (const [colour, path] of shapes) {
      pen.fillStyle = COLOURS[colour];
      pen.fill(new Path2D(path));
    }
    pen.strokeStyle = "rgb(255 255 255 / 0.4)"; // the same thin outline as .flag-outline
    pen.lineWidth = 480 / flagWidth;
    pen.stroke(new Path2D(shapes[0][1]));
    const [target, format] = [gl.TEXTURE_2D_ARRAY, gl.RGBA];
    gl.texSubImage3D(target, 0, 0, 0, layer, width, height, 1, format, gl.UNSIGNED_BYTE, paper);
  });
}
