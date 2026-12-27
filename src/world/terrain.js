// ============================================================================
// The ground of the whole world: one endless height function, the same on the CPU (collisions, placing things)
// and on the GPU (geometry in the vertex shader, normals per pixel).
//
// It is built from one small tileable noise tile (value, gradient, a second noise), sampled at five scales and
// rotations. The vertex shader reads the tile with texelFetch and blends by hand, so its heights match the
// JavaScript ones to float precision; the fragment shader uses filtered reads (it only needs slopes and masks).
// Noise helpers after Abyssal Garden (MIT, Maksymilian Dendura).
// ============================================================================
import * as THREE from 'three';
import { ihash, floor, cos, sin, hypot } from '../core/math.js';

export const TILE = 256;
const tile = new Float32Array(TILE * TILE * 4);

// tileable value-noise fbm: lattice hashes wrap at the period of each octave
const tnoise = (x, y, per, seed) => {
  const ix = floor(x), iy = floor(y); let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const w = (v) => ((v % per) + per) % per;
  const a = ihash(w(ix), w(iy), seed), b = ihash(w(ix + 1), w(iy), seed), c = ihash(w(ix), w(iy + 1), seed), d = ihash(w(ix + 1), w(iy + 1), seed);
  return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
};
const tfbm = (u, v, per, oct, seed) => {
  let a = 0.5, s = 0;
  for (let i = 0; i < oct; i++) { s += a * tnoise(u * per + i * 7.3, v * per + i * 3.1, per, seed + i * 17); per *= 2; a *= 0.5; }
  return s / (1 - 2 * a);
};
{
  const N = TILE, r = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, v = (j + 0.5) / N;
    r[i + N * j] = tfbm(u, v, 4, 6, 11);
    tile[(i + N * j) * 4 + 3] = tfbm(u, v, 8, 5, 301);
  }
  // normalise the value channel to span 0..1 (fbm of value noise bunches around 0.5)
  let lo = 1, hi = 0; for (const x of r) { if (x < lo) lo = x; if (x > hi) hi = x; }
  for (let k = 0; k < r.length; k++) r[k] = (r[k] - lo) / (hi - lo);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = (i + N * j) * 4, w = (a) => (a + N) % N;
    tile[k] = r[i + N * j];
    tile[k + 1] = (r[w(i + 1) + N * j] - r[w(i - 1) + N * j]) * N * 0.5; // d/du
    tile[k + 2] = (r[i + N * w(j + 1)] - r[i + N * w(j - 1)]) * N * 0.5; // d/dv
  }
}

// ---------------------------------------------------------------- the five samples: wavelength (m), rotation, offset
const SM = [
  { L: 9000, th: 0.35, ou: 0.13, ov: 0.71 }, // K: where the land is
  { L: 2600, th: 0.0, ou: 0.37, ov: 0.19 },  // A: the big relief
  { L: 900, th: 0.9, ou: 0.61, ov: 0.43 },   // M: where the rock mesas stand
  { L: 211, th: 1.7, ou: 0.07, ov: 0.83 },   // C: medium relief, edges
  { L: 17, th: 0.5, ou: 0.29, ov: 0.57 },    // E: small bumps
].map((s) => ({ ...s, c: cos(s.th) / s.L, s: sin(s.th) / s.L }));
// world origin of the game inside the noise (chosen at start so that the start is a quiet open sea floor)
const OFF = { x: 0, z: 0 };

// CPU tile read: value + gradient (bilinear, same texel convention as the GPU)
const T4 = new Float64Array(4);
function tileAt(u, v) {
  const x = u * TILE - 0.5, y = v * TILE - 0.5, ix = floor(x), iy = floor(y), fx = x - ix, fy = y - iy;
  const i0 = ix & 255, j0 = iy & 255, i1 = (i0 + 1) & 255, j1 = (j0 + 1) & 255;
  const a = (i0 + TILE * j0) * 4, b = (i1 + TILE * j0) * 4, c = (i0 + TILE * j1) * 4, d = (i1 + TILE * j1) * 4;
  for (let k = 0; k < 4; k++) {
    const p = tile[a + k] + (tile[b + k] - tile[a + k]) * fx, q = tile[c + k] + (tile[d + k] - tile[c + k]) * fx;
    T4[k] = p + (q - p) * fy;
  }
}
// dual numbers [value, d/dx, d/dz] in preallocated triples
const D = Array.from({ length: 5 }, () => new Float64Array(4));
function samples(x, z) {
  x += OFF.x; z += OFF.z;
  for (let k = 0; k < 5; k++) {
    const s = SM[k]; tileAt(s.c * x - s.s * z + s.ou, s.s * x + s.c * z + s.ov);
    const d = D[k]; d[0] = T4[0]; d[1] = T4[1] * s.c + T4[2] * s.s; d[2] = -T4[1] * s.s + T4[2] * s.c; d[3] = T4[3];
  }
}
const ss = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
const dss = (a, b, x) => { x = (x - a) / (b - a); return x <= 0 || x >= 1 ? 0 : 6 * x * (1 - x) / (b - a); };

// The terrain. Fills O = [height, dh/dx, dh/dz, mesa mask, land mask]. Keep in step with TERRAIN_GLSL below.
export const O = new Float64Array(5);
export function terrain(x, z) {
  samples(x, z);
  const K = D[0], A = D[1], M = D[2], C = D[3], E = D[4];
  // rolling sea floor
  let h = -46 + 24 * (A[0] - 0.5) + 5 * (C[0] - 0.5) + 0.45 * (E[0] - 0.5);
  let hx = 24 * A[1] + 5 * C[1] + 0.45 * E[1], hz = 24 * A[2] + 5 * C[2] + 0.45 * E[2];
  // rock mesas: steep-sided plateaus with rough tops
  const mv = M[0] + 0.22 * (C[0] - 0.5), mm = ss(0.6, 0.665, mv), dm = dss(0.6, 0.665, mv);
  const mh = 13 + 30 * A[3] + 7 * (C[0] - 0.5) + 1.3 * (E[0] - 0.5);
  h += mm * mh;
  hx += dm * (M[1] + 0.22 * C[1]) * mh + mm * (7 * C[1] + 1.3 * E[1]);
  hz += dm * (M[2] + 0.22 * C[2]) * mh + mm * (7 * C[2] + 1.3 * E[2]);
  // land: the sea floor climbs out of the water into islands with hills
  const kv = K[0] + 0.1 * (A[0] - 0.5), lm = ss(0.6, 0.72, kv), dl = dss(0.6, 0.72, kv);
  const hl = ss(0.7, 0.95, kv), dhl = dss(0.7, 0.95, kv);
  const lh = 3 + 95 * hl + 16 * (A[0] - 0.5) * hl + 9 * (C[0] - 0.5) * (0.25 + hl) + 0.6 * (E[0] - 0.5);
  const kx = K[1] + 0.1 * A[1], kz = K[2] + 0.1 * A[2];
  const lhx = (95 + 16 * (A[0] - 0.5) + 9 * (C[0] - 0.5)) * dhl * kx + 16 * hl * A[1] + 9 * (0.25 + hl) * C[1] + 0.6 * E[1];
  const lhz = (95 + 16 * (A[0] - 0.5) + 9 * (C[0] - 0.5)) * dhl * kz + 16 * hl * A[2] + 9 * (0.25 + hl) * C[2] + 0.6 * E[2];
  O[1] = hx + (lhx - hx) * lm + (lh - h) * dl * kx;
  O[2] = hz + (lhz - hz) * lm + (lh - h) * dl * kz;
  O[0] = h + (lh - h) * lm;
  O[3] = mm * (1 - lm); O[4] = lm;
  return O[0];
}
export const heightAt = (x, z) => terrain(x, z);

// picks the game's origin: an open, mesa-free stretch of sea floor far from land
export function chooseOrigin() {
  let best = 1e9, bx = 0, bz = 0;
  for (let i = 0; i < 4000; i++) {
    const x = (ihash(i, 1, 7) - 0.5) * 40000, z = (ihash(i, 2, 7) - 0.5) * 40000;
    OFF.x = x; OFF.z = z; samples(0, 0);
    const K = D[0], M = D[2];
    // want: K low (deep sea) but an island within a few km; no mesa right here but some nearby
    const score = Math.abs(K[0] - 0.5) * 3 + Math.abs(M[0] - 0.52) * 4 + Math.abs(D[1][0] - 0.45);
    if (score < best) { best = score; bx = x; bz = z; }
  }
  OFF.x = bx; OFF.z = bz;
  return OFF;
}

// ---------------------------------------------------------------- GPU side
export function makeNoiseTextures() {
  const f = new THREE.DataTexture(tile, TILE, TILE, THREE.RGBAFormat, THREE.FloatType);
  f.magFilter = f.minFilter = THREE.NearestFilter; f.wrapS = f.wrapT = THREE.RepeatWrapping; f.needsUpdate = true;
  const half = new Uint16Array(tile.length);
  for (let i = 0; i < tile.length; i++) half[i] = THREE.DataUtils.toHalfFloat(tile[i]);
  const h = new THREE.DataTexture(half, TILE, TILE, THREE.RGBAFormat, THREE.HalfFloatType);
  h.magFilter = h.minFilter = THREE.LinearFilter; h.wrapS = h.wrapT = THREE.RepeatWrapping; h.needsUpdate = true;
  return { exact: f, smooth: h };
}

const f = (x) => (Number.isInteger(x) ? x + '.' : String(x));
// terrainD(p) -> TerrainOut {h, grad (dh/dx, dh/dz), mesa, land}; EXACT picks the texelFetch path (vertex shaders)
export const TERRAIN_GLSL = /* glsl */`
uniform sampler2D uNoiseF;
uniform sampler2D uNoiseH;
uniform vec2 uTerrOff;
struct TerrainOut { float h; vec2 g; float mesa; float land; };
vec4 tileExact(vec2 uv) {
  vec2 x = uv * ${f(TILE)} - .5; vec2 i = floor(x); vec2 fr = x - i;
  ivec2 i0 = ivec2(i) & ${TILE - 1}; ivec2 i1 = (i0 + 1) & ${TILE - 1};
  vec4 a = texelFetch(uNoiseF, i0, 0), b = texelFetch(uNoiseF, ivec2(i1.x, i0.y), 0), c = texelFetch(uNoiseF, ivec2(i0.x, i1.y), 0), d = texelFetch(uNoiseF, i1, 0);
  return mix(mix(a, b, fr.x), mix(c, d, fr.x), fr.y);
}
#ifdef TERRAIN_EXACT
#define TILE_AT(uv) tileExact(uv)
#else
#define TILE_AT(uv) texture(uNoiseH, uv)
#endif
float dss_(float a, float b, float x) { x = (x - a) / (b - a); return (x <= 0. || x >= 1.) ? 0. : 6. * x * (1. - x) / (b - a); }
float ss_(float a, float b, float x) { x = clamp((x - a) / (b - a), 0., 1.); return x * x * (3. - 2. * x); }
// one sample: xyz = value, d/dx, d/dz ; w = second noise
vec4 tsample(vec2 p, vec2 cs, vec2 o) {
  vec4 t = TILE_AT(vec2(cs.x * p.x - cs.y * p.y, cs.y * p.x + cs.x * p.y) + o);
  return vec4(t.r, t.g * cs.x + t.b * cs.y, -t.g * cs.y + t.b * cs.x, t.a);
}
TerrainOut terrainD(vec2 pw) {
  vec2 p = pw + uTerrOff;
  vec4 K = tsample(p, vec2(${f(SM[0].c)}, ${f(SM[0].s)}), vec2(${f(SM[0].ou)}, ${f(SM[0].ov)}));
  vec4 A = tsample(p, vec2(${f(SM[1].c)}, ${f(SM[1].s)}), vec2(${f(SM[1].ou)}, ${f(SM[1].ov)}));
  vec4 M = tsample(p, vec2(${f(SM[2].c)}, ${f(SM[2].s)}), vec2(${f(SM[2].ou)}, ${f(SM[2].ov)}));
  vec4 C = tsample(p, vec2(${f(SM[3].c)}, ${f(SM[3].s)}), vec2(${f(SM[3].ou)}, ${f(SM[3].ov)}));
  vec4 E = tsample(p, vec2(${f(SM[4].c)}, ${f(SM[4].s)}), vec2(${f(SM[4].ou)}, ${f(SM[4].ov)}));
  float h = -46. + 24. * (A.x - .5) + 5. * (C.x - .5) + .45 * (E.x - .5);
  vec2 g = 24. * A.yz + 5. * C.yz + .45 * E.yz;
  float mv = M.x + .22 * (C.x - .5), mm = ss_(.6, .665, mv), dm = dss_(.6, .665, mv);
  float mh = 13. + 30. * A.w + 7. * (C.x - .5) + 1.3 * (E.x - .5);
  h += mm * mh;
  g += dm * (M.yz + .22 * C.yz) * mh + mm * (7. * C.yz + 1.3 * E.yz);
  float kv = K.x + .1 * (A.x - .5), lm = ss_(.6, .72, kv), dl = dss_(.6, .72, kv);
  float hl = ss_(.7, .95, kv), dhl = dss_(.7, .95, kv);
  float lh = 3. + 95. * hl + 16. * (A.x - .5) * hl + 9. * (C.x - .5) * (.25 + hl) + .6 * (E.x - .5);
  vec2 kg = K.yz + .1 * A.yz;
  vec2 lg = (95. + 16. * (A.x - .5) + 9. * (C.x - .5)) * dhl * kg + 16. * hl * A.yz + 9. * (.25 + hl) * C.yz + .6 * E.yz;
  TerrainOut o;
  o.g = mix(g, lg, lm) + (lh - h) * dl * kg;
  o.h = mix(h, lh, lm);
  o.mesa = mm * (1. - lm); o.land = lm;
  return o;
}
`;

// ---------------------------------------------------------------- clipmap geometry
// Level 0 is a full grid of M x M cells; the others are the same grid with the middle cut out. Vertices carry
// integer grid coordinates; the vertex shader places, morphs and lifts them.
export function clipmapGeometry(M, hole) {
  const n = M + 1, pos = new Float32Array(n * n * 3), idx = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = (i + n * j) * 3; pos[k] = i - M / 2; pos[k + 1] = 0; pos[k + 2] = j - M / 2; }
  const H = hole ? M / 4 - 2 : 0;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const x = i - M / 2, z = j - M / 2;
    if (hole && x >= -H && x < H && z >= -H && z < H) continue;
    const a = i + n * j, b = a + 1, c = a + n, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(n * n < 65536 ? new THREE.BufferAttribute(new Uint16Array(idx), 1) : new THREE.BufferAttribute(new Uint32Array(idx), 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  return g;
}
// vertex placement shared by the terrain materials: needs uniforms uLevel = (spacing, centre x, centre z, M/2)
export const CLIPMAP_VERT_GLSL = /* glsl */`
uniform vec4 uLevel;
vec2 clipXZ(vec3 gridPos) {
  vec2 ij = gridPos.xz;
  float edge = max(abs(ij.x), abs(ij.y));
  float k = clamp((edge - (uLevel.w - 16.)) / 10., 0., 1.);
  vec2 odd = fract(ij * .5) * 2.;
  return uLevel.yz + (ij - odd * k) * uLevel.x;
}
`;
