export const BIOME = { R0: 4500, R1: 7000, E0: 0.64, E1: 0.77 };
export const TROPICAL = 0, MOUNTAIN = 1, SNOW = 2, DESERT = 3;
export const BIOME_SHAPE = { relief: [1, 3.5, 2, 0.5], land: [0, 0.06, 0.04, 0.16], snowLine: 150 };

const ss = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
const B4 = new Float64Array(4);
// fills o[0..3] (tropical, mountain, snow, desert) and returns o; with no o, a shared array (read it at once)
export function biome(x, z, o = B4) {
  const r = Math.hypot(x, z);
  const far = ss(BIOME.R0, BIOME.R1, r + 700 * Math.sin(x * 0.0009 + 1.7) * Math.sin(z * 0.0011 + 0.4));
  if (far <= 0) { o[0] = 1; o[1] = o[2] = o[3] = 0; return o; }
  const a = 0.42 * Math.sin(x * 0.00061 + 1.3 * Math.sin(z * 0.00047 + 0.5)) + 0.26 * Math.sin(z * 0.00113 - x * 0.00037 + 2.1);
  const ca = Math.cos(a), sa = Math.sin(a), ir = 1 / Math.max(r, 1), dx = (x * ca - z * sa) * ir, dz = (x * sa + z * ca) * ir;
  const wm = ss(BIOME.E0, BIOME.E1, dx), wt = ss(BIOME.E0, BIOME.E1, -dx), ws = ss(BIOME.E0, BIOME.E1, -dz), wd = ss(BIOME.E0, BIOME.E1, dz);
  const k = far / (wm + wt + ws + wd);
  o[1] = wm * k; o[2] = ws * k; o[3] = wd * k; o[0] = 1 - o[1] - o[2] - o[3];
  return o;
}
// the biome that rules a place: 0..3
export function biomeAt(x, z) {
  const o = biome(x, z); let b = 0;
  for (let i = 1; i < 4; i++) if (o[i] > o[b]) b = i;
  return b;
}

const f = (x) => (Number.isInteger(x) ? x + '.' : String(x));
export const BIOME_GLSL = /* glsl */`
float bss_(float a, float b, float x) { x = clamp((x - a) / (b - a), 0., 1.); return x * x * (3. - 2. * x); }
// x tropical, y mountain, z snow, w desert; sum 1 (pw = world x, z)
vec4 biomeW(vec2 pw) {
  float r = length(pw);
  float far = bss_(${f(BIOME.R0)}, ${f(BIOME.R1)}, r + 700. * sin(pw.x * .0009 + 1.7) * sin(pw.y * .0011 + .4));
  if (far <= 0.) return vec4(1., 0., 0., 0.);
  float a = .42 * sin(pw.x * .00061 + 1.3 * sin(pw.y * .00047 + .5)) + .26 * sin(pw.y * .00113 - pw.x * .00037 + 2.1);
  float ca = cos(a), sa = sin(a), ir = 1. / max(r, 1.);
  float dx = (pw.x * ca - pw.y * sa) * ir, dz = (pw.x * sa + pw.y * ca) * ir;
  float wm = bss_(${f(BIOME.E0)}, ${f(BIOME.E1)}, dx), wt = bss_(${f(BIOME.E0)}, ${f(BIOME.E1)}, -dx);
  float ws = bss_(${f(BIOME.E0)}, ${f(BIOME.E1)}, -dz), wd = bss_(${f(BIOME.E0)}, ${f(BIOME.E1)}, dz);
  float k = far / (wm + wt + ws + wd);
  return vec4(1. - (wm + ws + wd) * k, wm * k, ws * k, wd * k);
}
// The colour of dry land, per biome. alb = the rock colour the terrain shader already made, p = world position,
// slope = 1 - normal.y, B = the mid-scale detail sample (b height, a mottling), big = the slow mottling (0..1).
// Tropical is exactly what the terrain shader did before: beach, grass, bare rock where steep.
vec3 landCol(vec3 alb, vec3 p, float slope, vec4 B, float big) {
  vec4 w = biomeW(p.xz);
  float n = B.a - .5, lit = .6 + .6 * B.b;
  float flat_ = 1. - bss_(.25, .5, slope), steep = bss_(.3, .55, slope);
  float g = bss_(1.2, 4.5, p.y + n * 2.) * flat_;
  vec3 beach = vec3(.66, .58, .40) * (.7 + .4 * B.b);
  vec3 c = mix(beach, mix(vec3(.085, .25, .05), vec3(.17, .29, .065), big) * lit, g);
  c = mix(c, alb * 2.2, steep * .8);
  if (w.x > .999) return c;
  c *= w.x;
  vec3 rockc = mix(vec3(.21, .21, .22), vec3(.33, .30, .27), big) * (.55 + .7 * B.b);
  vec3 snow = vec3(.78, .84, .95) * (.86 + .2 * B.b);
  if (w.y > .001) {      // mountain: dark meadows, scree higher up, grey rock, snow above the snow line
    float line = ${f(BIOME_SHAPE.snowLine)} + 70. * (big - .5) + n * 34.;
    vec3 m = mix(vec3(.06, .19, .055), vec3(.15, .23, .07), big) * lit;
    m = mix(m, vec3(.21, .20, .13) * lit, bss_(80., 140., p.y + n * 20.));
    m = mix(beach * vec3(.72, .74, .8), m, g);
    m = mix(m, rockc, bss_(.2, .42, slope));
    m = mix(m, snow, bss_(line, line + 36., p.y) * (1. - bss_(.5, .8, slope)));
    c += m * w.y;
  }
  if (w.z > .001) {      // snow country: white from the shore up, dark wet rock where it is too steep to hold
    vec3 s = mix(vec3(.30, .32, .35) * lit, snow, bss_(.4, 2.6, p.y + n * 1.6));
    s = mix(s, snow * vec3(.80, .88, 1.), bss_(.55, .8, big) * .5);          // blue hollows
    s = mix(s, rockc * vec3(.8, .9, 1.05), bss_(.42, .7, slope + n * .1));
    c += s * w.z;
  }
  if (w.w > .001) {      // desert: dunes in two sands, banded red rock where steep
    vec3 d = mix(vec3(.72, .47, .23), vec3(.86, .66, .38), big) * (.74 + .36 * B.b);
    d = mix(d, vec3(.90, .78, .56) * (.8 + .3 * B.b), bss_(3., .5, p.y));      // pale wet sand by the water
    float bed = fract(p.y * .085 + big * 1.6 + n * .25);
    vec3 red = mix(vec3(.46, .17, .08), vec3(.70, .36, .16), bss_(.25, .55, bed) * bss_(1., .8, bed)) * (.6 + .6 * B.b);
    d = mix(d, red, bss_(.16, .36, slope));
    c += d * w.w;
  }
  return c;
}
`;
