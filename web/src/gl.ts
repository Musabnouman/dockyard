/** Small programs for the graphics chip. The goo and the light in the yard draw with them. */

const NO_CHIP = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/**
 * What draws in this canvas with the graphics chip, or null if there is none. Then the processor can
 * paint the pictures as well, but it needs half a second for each and has no time for the page.
 * A browser should say so if it is asked for no "major performance caveat". On Linux it may not know.
 */
export function chip(canvas: HTMLCanvasElement, wishes: WebGLContextAttributes) {
  const gl = canvas.getContext("webgl2", { ...wishes, failIfMajorPerformanceCaveat: true });
  const its = gl?.getExtension("WEBGL_debug_renderer_info");
  const name = gl?.getParameter(its ? its.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  return NO_CHIP.test(name) ? null : gl;
}

/** Covers the whole picture. */
export const WHOLE = `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

export type Values = Record<string, number | readonly number[]>;

/** One step of a drawing: call it with the values it needs, then draw. */
export interface Pass {
  (values: Values): void;
  /** Until then, using it would hold up the page: the graphics driver is still busy. */
  compiled: Promise<void>;
  works(): boolean;
}

/** `slots` says in which place each texture lies that the program reads. */
export function pass(
  gl: WebGL2RenderingContext,
  vertex: string,
  fragment: string,
  slots: Record<string, number> = {},
): Pass {
  const program = gl.createProgram();
  for (const [kind, text] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind);
    if (!shader) continue;
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  // From here the driver compiles in the background. Every question about the result would wait for
  // it, except this one.
  gl.linkProgram(program);
  const later = gl.getExtension("KHR_parallel_shader_compile");
  const busy = () => later && !gl.getProgramParameter(program, later.COMPLETION_STATUS_KHR);
  async function compiled() {
    do await new Promise((done) => setTimeout(done, 50));
    while (!gl.isContextLost() && busy());
  }

  let places: Map<string, WebGLUniformLocation> | null = null;
  const find = () => {
    const found = new Map<string, WebGLUniformLocation>();
    gl.useProgram(program);
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(program, i)?.name ?? "";
      const place = gl.getUniformLocation(program, name);
      if (!place) continue;
      const slot = slots[name];
      if (slot === undefined) found.set(name, place);
      else gl.uniform1i(place, slot);
    }
    return found;
  };
  const use = (values: Values) => {
    places ??= find();
    gl.useProgram(program);
    for (const [name, place] of places) {
      const value = values[name];
      if (typeof value === "number") gl.uniform1f(place, value);
      else if (value) gl.uniform2fv(place, value);
    }
  };
  return Object.assign(use, {
    compiled: compiled(),
    works: () => gl.getProgramParameter(program, gl.LINK_STATUS),
  });
}
