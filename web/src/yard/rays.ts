/**
 * The floodlight above the right corner. Shutters in front of the lamp cut its light into beams, and
 * dust drifts through them.
 */

import { pass, WHOLE } from "../gl";

const LIGHT = `#version 300 es
precision highp float;
uniform vec2 size;  // of the picture on the page
uniform float dots; // of the canvas for one of the page
uniform float time;
out vec4 fragColor;

const vec3 WARM = vec3(0.9, 0.82, 0.73);

// A number from 0 to 1 for every place: always the same one, and nothing like its neighbours'.
float dice(ivec2 place) {
  uint n = uint(place.x) * 0x9E3779B1u + uint(place.y) * 0x85EBCA77u;
  n = (n ^ (n >> 15)) * 0xC2B2AE3Du;
  n = (n ^ (n >> 13)) * 0x27D4EB2Fu;
  return float(n >> 8) / 16777215.0;
}

// Soft hills between those numbers.
float cloud(vec2 p) {
  ivec2 at = ivec2(floor(p));
  vec2 way = smoothstep(0.0, 1.0, fract(p));
  return mix(mix(dice(at), dice(at + ivec2(1, 0)), way.x),
             mix(dice(at + ivec2(0, 1)), dice(at + ivec2(1, 1)), way.x), way.y);
}

void main() {
  vec2 lamp = vec2(size.x, -0.2 * size.y);
  vec2 place = vec2(gl_FragCoord.x, size.y * dots - gl_FragCoord.y) / dots;
  vec2 way = (place - lamp) / max(size.x, size.y);
  float far = length(way);
  float turn = atan(-way.x, way.y); // 0 is straight down, a quarter turn is to the left

  // A wide shutter and a narrow one, which move against each other.
  float beams = 0.6 * cloud(vec2(turn * 8.0 + time * 0.3, 0.5))
              + 0.4 * cloud(vec2(turn * 21.0 - time * 0.5, 9.5));
  float cone = cos(min(turn, 1.5708)) * mix(0.3, 1.0, smoothstep(0.2, 0.8, beams));

  // The dust drifts down and to the left, big clouds slower than small ones.
  float dust = 0.65 * cloud(way * 5.0 + time * vec2(0.09, -0.07))
             + 0.35 * cloud(way * 13.0 + time * vec2(0.2, -0.16));

  // Light gets weaker on its way. Close to the lamp the air itself seems to shine.
  float beam = 1.25 * cone * mix(0.4, 1.2, dust) / (1.0 + 11.0 * far * far);
  float glow = 1.15 * exp(-7.0 * far) * smoothstep(1.8, 0.7, turn);
  float level = 1.0 - exp(-(beam + glow)); // never brighter than white

  // Eight bits for a colour would show as rings in the dark. A little noise hides them.
  float noise = (dice(ivec2(gl_FragCoord.xy)) - 0.5) / 255.0;
  fragColor = vec4(clamp(WARM * level * level + noise, 0.0, level), level);
}`;

const DOTS = 0.5; // soft light needs few
const SPEED = 0.35;
const [AWAKE, SETTLING] = [4_800, 2_000]; // milliseconds, the second one at the end of the first

/**
 * Shines while the canvas can be seen. The dust moves for some seconds after `wake`, then it comes
 * to rest: nobody wants movement next to what they read, or a computer that draws all day. With
 * `still`, it never moves.
 */
export function shine(canvas: HTMLCanvasElement, still: boolean) {
  const gl = canvas.getContext("webgl2", {
    antialias: false,
    depth: false,
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return { wake() {}, stop() {} };
  const putLight = pass(gl, WHOLE, LIGHT);

  let clock = 0;
  let last = 0;
  let rests = 0; // the moment when the dust has come to rest
  let waiting = 0;
  let visible = false;
  function draw(now: number) {
    waiting = 0;
    if (!gl || gl.isContextLost()) return;
    const { clientWidth: width, clientHeight: height } = canvas;
    const [w, h] = [Math.ceil(width * DOTS), Math.ceil(height * DOTS)];
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    const pace = Math.max(0, Math.min(1, (rests - now) / SETTLING));
    clock += (Math.min(50, now - last) / 1000) * SPEED * pace;
    last = now;
    gl.viewport(0, 0, w, h);
    putLight({ size: [width, height], dots: DOTS, time: clock });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!still && pace > 0) next();
  }
  function next() {
    // The dust is slow: every second picture is enough.
    if (visible) waiting ||= requestAnimationFrame(() => (waiting = requestAnimationFrame(draw)));
  }
  const again = () => {
    cancelAnimationFrame(waiting);
    waiting = 0;
    next();
  };
  const wake = () => {
    rests = performance.now() + AWAKE;
    next();
  };
  const seen = new IntersectionObserver((entries) => {
    visible = entries.at(-1)?.isIntersecting ?? false;
    again();
  });
  const sized = new ResizeObserver(again);
  putLight.compiled.then(() => {
    wake();
    seen.observe(canvas);
    sized.observe(canvas);
  });
  return {
    wake,
    stop() {
      visible = false;
      cancelAnimationFrame(waiting);
      seen.disconnect();
      sized.disconnect();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
