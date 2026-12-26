/**
 * Dust in the light of the floodlight above the right corner. The light is "Light Rays" by React
 * Bits (see public/third-party-notices.md), reduced to the one lamp that Dockyard needs.
 */

import { pass, WHOLE } from "../gl";

const LIGHT = `#version 300 es
precision highp float;
uniform vec2 size;  // of the picture on the page
uniform float dots; // of the canvas for one of the page
uniform float time;
out vec4 fragColor;

const vec3 COLOR = 0.9 * vec3(1.0, 0.9137, 0.8118);
const float SPREAD = 0.9, REACH = 2.4, GLOW = 0.5, HAZE = 0.7, INTENSITY = 0.55, SHARPNESS = 0.35;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), w.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), w.x), w.y);
}

float shape(float strength, float width) {
  float edge = max(mix(0.5, 0.08, SHARPNESS), width);
  return mix(strength, smoothstep(0.62 - edge, 0.62 + edge, strength), SHARPNESS);
}

void main() {
  vec2 lamp = vec2(size.x, -0.2 * size.y);
  vec2 delta = vec2(gl_FragCoord.x, size.y * dots - gl_FragCoord.y) / dots - lamp;
  float far = length(delta);
  vec2 dir = delta / max(far, 1e-4);
  float angle = dir.y;
  float slope = fwidth(angle);
  float longest = max(size.x, size.y);
  float depth = far / longest;

  float source = exp(-depth * depth * 9.0) * 0.9 + exp(-depth * 3.2) * 0.25;
  float glow = GLOW * source * smoothstep(-0.2, 0.6, angle);
  float beam = pow(max(angle, 0.0), 1.0 / SPREAD)
    * clamp(1.0 - far / (longest * REACH), 0.0, 1.0) * clamp(1.0 - depth, 0.5, 1.0);
  float reveal = INTENSITY * (1.0 - smoothstep(2.25, 2.6, depth));

  float a = angle * 36.2214 + time * 1.5;
  float b = -angle * 21.11349 + time * 1.5;
  float c = angle * 22.3991 + time * 1.1;
  float d = -angle * 18.0234 + time * 1.1;
  float wide = abs(0.15 * 36.2214 * cos(a) + 0.2 * 21.11349 * sin(b)) * slope;
  float narrow = abs(0.15 * 22.3991 * cos(c) + 0.2 * 18.0234 * sin(d)) * slope;
  float rays = beam * (0.5 * shape(clamp(0.75 + 0.15 * sin(a) + 0.2 * cos(b), 0.0, 1.0), wide)
                     + 0.4 * shape(clamp(0.75 + 0.15 * sin(c) + 0.2 * cos(d), 0.0, 1.0), narrow));

  float around = atan(-dir.x, dir.y);
  vec2 drift = vec2(around * 2.2 + time * 0.035, depth * 2.6 - time * 0.11);
  float fog = 0.65 * noise(drift * vec2(3.0, 1.0)) + 0.35 * noise(drift * vec2(7.0, 2.3) + 4.1);
  rays *= mix(1.0, 0.25 + 1.2 * fog, HAZE);

  float light = (rays + glow) * reveal;
  float level = light < 0.75 ? light : 0.75 + 0.25 * (1.0 - exp(-(light - 0.75) / 0.25));
  vec3 color = mix(COLOR, vec3(COLOR.r), smoothstep(0.8, 1.0, level) * 0.45);
  // Without this, eight bits per colour would show as rings in the dark
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 shown = clamp(color * level, 0.0, 1.0) * level + (grain - 0.5) / 255.0;
  fragColor = vec4(clamp(shown, 0.0, level), level);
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
