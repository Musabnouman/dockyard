import { TIMES } from "./growth";

/** How far a strand's influence goes, in page pixels. */
export const REACH = 30;

const COMMON = `#version 300 es
precision highp float;
precision highp sampler2D;
#define REACH ${REACH.toFixed(1)}
#define AGE .2
#define BODY ${TIMES.body.toFixed(3)}
#define THIN ${TIMES.thin.toFixed(3)}
#define GONE ${TIMES.gone.toFixed(3)}
#define WAY ${TIMES.way.toFixed(3)}
uniform vec2 page;     // the page, in its pixels
uniform vec2 center;   // it all comes as a ring around this point
uniform float near;    // from there to the first corner
uniform float len;     // from the first corner to the opposite one
`;

/** A rectangle around every piece of a strand, wide enough for everything it touches. */
export const PIECE = `${COMMON}
layout(location = 0) in vec4 ends;
layout(location = 1) in vec4 facts;
out vec2 here;
flat out vec4 line;
flat out vec4 fact;
void main() {
  vec2 a = ends.xy, b = ends.zw;
  vec2 way = normalize(b - a + 1e-4);
  vec2 side = vec2(-way.y, way.x);
  float tail = facts.w < .5 ? REACH : 10.; // a feeler ends here, the others go on
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  here = mix(a - way * 10., b + way * tail, corner.x) + side * (corner.y * 2. - 1.) * REACH;
  line = ends;
  fact = facts;
  gl_Position = vec4(here / page * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
}`;

/**
 * What a point has to know about one of the strands around it: when its tip comes past, how far away
 * it is and how thick it gets. The depth test throws away all the others. For the goo that is the
 * strand that covers the point first, for the shadow the first one that comes near.
 */
export const STRANDS = `${COMMON}
uniform float shade;
in vec2 here;
flat in vec4 line;
flat in vec4 fact;
out vec4 map;
void main() {
  vec2 way = line.zw - line.xy;
  float t = clamp(dot(here - line.xy, way) / dot(way, way), 0., 1.);
  float far = distance(here, line.xy + way * t);
  map = vec4(mix(fact.x, fact.y, t), far, max(.2, mix(fact.z, fact.w, t)), 1.);
  float time = max(0., map.x) + (shade > .5 ? far * .003 : AGE * pow(far / map.z, 3.));
  gl_FragDepth = time / (1. + time);
}`;

/** When is a point covered, by a strand or by the body that closes over the net behind the tips? */
export const FIELD = `${COMMON}
uniform sampler2D strands;
uniform sampler2D grain;
uniform vec2 size;
uniform float scale;
out vec4 field;

float when(ivec2 at) {
  vec4 strand = texelFetch(strands, clamp(at, ivec2(0), ivec2(size) - 1), 0);
  vec2 here = vec2(float(at.x) + .5, size.y - float(at.y) - .5) / scale;
  float u = (distance(here, center) - near) / len;
  float big = texture(grain, here / 560.).r - .5;
  float small = texture(grain, here / 190. + .37).g - .5;
  float body = BODY + WAY * u + big * .10 + small * .04;
  // Between two strands it hangs behind, like the skin between two fingers
  float s = strand.y / strand.z;
  float far = min(1., s * 2.6 / REACH);
  body += .045 * far * sqrt(far);
  // Quick at first and then hardly any thicker: that keeps it thin and gives it a pointed tip
  float thread = strand.x + AGE * s * s * s;
  float both = max(.03 - abs(thread - body), 0.) / .03;
  return min(thread, body) - both * both * .03 * .25;
}

void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  float a = when(at + ivec2(-1, 1)), b = when(at + ivec2(0, 1)), c = when(at + ivec2(1, 1));
  float d = when(at + ivec2(-1, 0)), e = when(at), f = when(at + ivec2(1, 0));
  float g = when(at + ivec2(-1, -1)), h = when(at + ivec2(0, -1)), i = when(at + ivec2(1, -1));
  float time = (a + c + g + i + 2. * (b + d + f + h) + 4. * e) / 16.;
  vec2 slope = vec2(c + 2. * f + i - a - 2. * d - g, g + 2. * h + i - a - 2. * b - c) / 8. * scale;
  field = vec4(time, slope, 0.);
}`;

/**
 * The goo itself. \`field\` says when it reaches a point; the difference to the time says how far that
 * point is from the edge. What makes it look wet are the reflections of a few lamps that exist only
 * in here.
 */
export const GOO = `${COMMON}
uniform sampler2D strands;
uniform sampler2D shades;
uniform sampler2D field;
uniform sampler2D grain;
uniform vec2 size;
uniform float scale;   // drawn pixels per page pixel
uniform vec2 ahead;    // the direction from corner to corner
uniform float time;    // from 0 to 1
uniform float clock;   // seconds
out vec4 color;

// A lamp is seen where the surface leans towards it by just the right amount. Where that changes
// within one dot, the light is wider and weaker instead of breaking up into dots.
float glint(float lean, float right, float width) {
  float soft = length(vec2(width, min(fwidth(lean), 1.) * .85));
  float x = (lean - right) / soft;
  return exp(-x * x) * width / soft;
}

void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec2 here = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / scale;
  vec4 f = texelFetch(field, at, 0);
  vec4 strand = texelFetch(strands, at, 0);
  float steep = length(f.yz) + 1e-6;
  vec2 away = f.yz / steep;

  // Where that is on the ring: out from its middle, and round it
  vec2 out1 = here - center;
  float far = length(out1);
  out1 /= far;
  vec2 round1 = vec2(-out1.y, out1.x);
  float turn = atan(out1.y * ahead.x - out1.x * ahead.y, dot(out1, ahead));
  float ring = time - WAY * (far - near) / len; // what time it is here, seen from the first corner

  // It flows: the light on it comes along with the ring, not quite as fast
  vec2 flow = vec2(far - .8 * time / WAY * len, turn * (near + len * .5));
  vec4 big = texture(grain, flow / vec2(620., 230.) + vec2(0., clock * .01));
  vec4 fine = texture(grain, flow / vec2(210., 84.) + (big.rg - .5) * .35);

  // The strand at this point, as thick as it is by now. Lumps run along it to the tip.
  float since = time - strand.x;
  float lump = .5 + .5 * sin((far - 1.7 * time / WAY * len) / 21. + big.r * 18.);
  float thick = since > 0. ? strand.z * pow(since / AGE, 1. / 3.) * (.86 + .4 * lump * lump) : 0.;
  float line = clamp((thick - strand.y) * scale + .5, 0., 1.) * min(1., thick * scale * 2.);
  // The body around it
  float inside = (time - f.x) / steep;
  float body = max(line, clamp(inside * scale + .5, 0., 1.));

  // How the surface leans: round on a strand, rising towards it on the skin, round at the edge
  float age = max(0., time - f.x);
  float fresh = exp(-age / .13);
  float q = strand.y / max(thick, .01);
  float on = smoothstep(1.15, .85, q);
  float ridge = thick > 0. ? (q < 1. ? q : exp((thick - strand.y) / 4.5)) : 0.;
  float edge = clamp(1. - inside / 7., 0., 1.) * (1. - on);
  vec2 lean = away * max(edge, ridge * mix(.5, .95, max(on, fresh)))
            + out1 * ((big.b - .5) * .25 + (fine.b - .5) * .25)
            + round1 * ((big.a - .5) * .55 + (fine.a - .5) * .5);

  float width = .19 + on * .16 / max(1., thick * scale);
  float up = dot(lean, vec2(-.30, -.954));
  float left = dot(lean, vec2(-.954, .30));
  float shine = glint(up, .46, width) + glint(left, .56, width) * .5 + glint(-up, .66, width) * .14;
  shine *= smoothstep(.36, .60, fine.r * .55 + big.r * .45);
  float wet = mix(.08, 1., fresh);
  vec3 goo = vec3(.013, .015, .018);
  goo += vec3(.84, .91, 1.) * shine * wet * 1.15;
  goo += vec3(.10, .13, .18) * pow(min(1., dot(lean, lean)), 2.) * wet;

  // Behind it lets the new page through, first between the strands and last where they are
  float hold = .035 * (.4 * on + .6 * smoothstep(.35, .65, big.g));
  float gone = smoothstep(THIN, GONE - .035, ring - hold);
  float alpha = body * (1. - gone);

  // The shadow it throws on the page in front of it, a little below
  ivec2 above = clamp(at + ivec2(vec2(-1.5, 5.) * scale), ivec2(0), ivec2(size) - 1);
  vec4 by = texelFetch(shades, above, 0);
  vec4 g = texelFetch(field, above, 0);
  float then = time - by.x;
  float wide = then > 0. ? by.z * pow(then / AGE, 1. / 3.) : 0.;
  float under = min(1., wide * wide * .2) * (1. - smoothstep(-1., 8., by.y - wide));
  float late = time - g.x;
  float front = smoothstep(-10., 2., late / (length(g.yz) + 1e-4)) * smoothstep(-.045, -.015, late);
  float shadow = max(under, front) * .32 * (1. - gone);

  color = vec4(goo * alpha, alpha + shadow * (1. - alpha));
}`;
